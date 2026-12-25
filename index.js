require("dotenv").config();
const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const db = require("./db");
const { auth, allow, SECRET } = require("./middleware");

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || true }));
app.use(express.json({ limit: "1mb" }));

const clean = (v, max = 10000) => String(v ?? "").trim().slice(0, max);
const emailOK = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const safeJob = (job) => ({ ...job, requirements: job.requirements || "" });

app.get("/api/health", (_req, res) => res.json({ status: "ok", service: "JobConnect NG API" }));

app.post("/api/auth/register", async (req, res) => {
  try {
    const name = clean(req.body.name, 100);
    const email = clean(req.body.email, 160).toLowerCase();
    const password = String(req.body.password || "");
    const role = ["seeker", "employer"].includes(req.body.role) ? req.body.role : "seeker";
    if (name.length < 2 || !emailOK(email) || password.length < 8) {
      return res.status(400).json({ error: "Enter your name, a valid email and a password of at least 8 characters." });
    }
    const hash = await bcrypt.hash(password, 12);
    const result = db.prepare("INSERT INTO users (name,email,password_hash,role) VALUES (?,?,?,?)").run(name,email,hash,role);
    const user = { id: result.lastInsertRowid, name, email, role };
    const token = jwt.sign(user, SECRET, { expiresIn: "7d" });
    res.status(201).json({ token, user });
  } catch (e) {
    if (String(e.message).includes("UNIQUE")) return res.status(409).json({ error: "An account with this email already exists." });
    res.status(500).json({ error: "Could not create your account." });
  }
});

app.post("/api/auth/login", async (req, res) => {
  const email = clean(req.body.email,160).toLowerCase();
  const password = String(req.body.password || "");
  const userRow = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
  if (!userRow || !(await bcrypt.compare(password,userRow.password_hash))) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  const user = { id:userRow.id, name:userRow.name, email:userRow.email, role:userRow.role };
  const token = jwt.sign(user, SECRET, { expiresIn: "7d" });
  res.json({ token, user });
});

app.get("/api/auth/me", auth, (req,res) => res.json({ user:req.user }));

app.get("/api/jobs", (req,res) => {
  const q = clean(req.query.q,120);
  const location = clean(req.query.location,120);
  const type = clean(req.query.type,60);
  const category = clean(req.query.category,80);
  const where = ["j.status = 'published'"];
  const args = [];
  if (q) { where.push("(j.title LIKE ? OR j.company LIKE ? OR j.description LIKE ? OR j.category LIKE ?)"); args.push(...Array(4).fill(`%${q}%`)); }
  if (location) { where.push("j.location LIKE ?"); args.push(`%${location}%`); }
  if (type) { where.push("j.job_type = ?"); args.push(type); }
  if (category) { where.push("j.category = ?"); args.push(category); }
  const rows = db.prepare(`SELECT j.*, u.name AS employer_name FROM jobs j JOIN users u ON u.id=j.employer_id WHERE ${where.join(" AND ")} ORDER BY j.created_at DESC`).all(...args);
  res.json({ jobs: rows.map(safeJob) });
});

app.get("/api/jobs/:id", (req,res) => {
  const job = db.prepare("SELECT j.*,u.name AS employer_name FROM jobs j JOIN users u ON u.id=j.employer_id WHERE j.id=? AND j.status='published'").get(Number(req.params.id));
  if (!job) return res.status(404).json({ error:"Job not found." });
  res.json({ job:safeJob(job) });
});

app.post("/api/jobs", auth, allow("employer","admin"), (req,res) => {
  const b = req.body || {};
  const fields = {
    title:clean(b.title,140), company:clean(b.company,140), location:clean(b.location,140),
    job_type:clean(b.job_type,50), workplace:clean(b.workplace,50), salary:clean(b.salary,100),
    experience:clean(b.experience,100), category:clean(b.category,80),
    description:clean(b.description,10000), requirements:clean(b.requirements,5000),
    application_url:clean(b.application_url,500)
  };
  if (!fields.title || !fields.company || !fields.location || !fields.job_type || !fields.workplace || fields.description.length < 30) {
    return res.status(400).json({ error:"Complete all required fields. Job descriptions must contain at least 30 characters." });
  }
  try {
    const url = new URL(fields.application_url);
    if (!["http:","https:"].includes(url.protocol)) throw new Error("Invalid URL");
  } catch { return res.status(400).json({ error:"Enter a valid external application URL beginning with https:// or http://." }); }
  const status = req.user.role === "admin" ? "published" : "pending";
  const result = db.prepare(`INSERT INTO jobs (employer_id,title,company,location,job_type,workplace,salary,experience,category,description,requirements,application_url,status)
    VALUES (@employer_id,@title,@company,@location,@job_type,@workplace,@salary,@experience,@category,@description,@requirements,@application_url,@status)`)
    .run({ employer_id:req.user.id, ...fields, status });
  res.status(201).json({ message:status==="pending" ? "Your job has been submitted for review." : "Job published.", id:result.lastInsertRowid });
});

app.get("/api/employer/jobs", auth, allow("employer","admin"), (req,res) => {
  const jobs = req.user.role === "admin"
    ? db.prepare("SELECT j.*,u.name AS employer_name FROM jobs j JOIN users u ON u.id=j.employer_id ORDER BY j.created_at DESC").all()
    : db.prepare("SELECT * FROM jobs WHERE employer_id=? ORDER BY created_at DESC").all(req.user.id);
  res.json({ jobs });
});

app.patch("/api/jobs/:id/status", auth, allow("employer","admin"), (req,res) => {
  const id = Number(req.params.id);
  const status = clean(req.body.status,20);
  if (!["published","closed","rejected"].includes(status)) return res.status(400).json({error:"Invalid status."});
  const job = db.prepare("SELECT * FROM jobs WHERE id=?").get(id);
  if (!job) return res.status(404).json({error:"Job not found."});
  if (req.user.role !== "admin" && job.employer_id !== req.user.id) return res.status(403).json({error:"You cannot manage this job."});
  db.prepare("UPDATE jobs SET status=? WHERE id=?").run(status,id);
  res.json({message:"Job status updated."});
});

app.delete("/api/jobs/:id", auth, allow("employer","admin"), (req,res) => {
  const id = Number(req.params.id);
  const job = db.prepare("SELECT * FROM jobs WHERE id=?").get(id);
  if (!job) return res.status(404).json({error:"Job not found."});
  if (req.user.role !== "admin" && job.employer_id !== req.user.id) return res.status(403).json({error:"You cannot delete this job."});
  db.prepare("DELETE FROM saved_jobs WHERE job_id=?").run(id);
  db.prepare("DELETE FROM jobs WHERE id=?").run(id);
  res.json({message:"Job deleted."});
});

app.post("/api/jobs/:id/save", auth, allow("seeker"), (req,res) => {
  const id = Number(req.params.id);
  const job = db.prepare("SELECT id FROM jobs WHERE id=? AND status='published'").get(id);
  if (!job) return res.status(404).json({error:"Job not found."});
  db.prepare("INSERT OR IGNORE INTO saved_jobs(user_id,job_id) VALUES(?,?)").run(req.user.id,id);
  res.json({message:"Job saved."});
});
app.delete("/api/jobs/:id/save", auth, allow("seeker"), (req,res) => {
  db.prepare("DELETE FROM saved_jobs WHERE user_id=? AND job_id=?").run(req.user.id,Number(req.params.id));
  res.json({message:"Job removed from saved jobs."});
});
app.get("/api/saved-jobs", auth, allow("seeker"), (req,res) => {
  const jobs = db.prepare("SELECT j.* FROM saved_jobs s JOIN jobs j ON j.id=s.job_id WHERE s.user_id=? AND j.status='published' ORDER BY s.created_at DESC").all(req.user.id);
  res.json({jobs});
});

app.get("/api/admin/stats", auth, allow("admin"), (_req,res) => {
  const users = db.prepare("SELECT COUNT(*) AS n FROM users").get().n;
  const jobs = db.prepare("SELECT COUNT(*) AS n FROM jobs").get().n;
  const pending = db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE status='pending'").get().n;
  res.json({users,jobs,pending});
});
app.patch("/api/admin/jobs/:id/review", auth, allow("admin"), (req,res) => {
  const status = req.body.status === "published" ? "published" : "rejected";
  const result = db.prepare("UPDATE jobs SET status=? WHERE id=?").run(status,Number(req.params.id));
  if (!result.changes) return res.status(404).json({error:"Job not found."});
  res.json({message:`Job ${status}.`});
});

// Create the first administrator only when these environment values are supplied.
(async () => {
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (email && password && !db.prepare("SELECT id FROM users WHERE email=?").get(email.toLowerCase())) {
    const hash = await bcrypt.hash(password,12);
    db.prepare("INSERT INTO users(name,email,password_hash,role) VALUES(?,?,?,'admin')").run("Platform Admin",email.toLowerCase(),hash);
    console.log("Initial admin account created.");
  }
})();

app.use((err,_req,res,_next) => {
  console.error(err);
  res.status(500).json({error:"Unexpected server error."});
});
const port = Number(process.env.PORT || 4000);
app.listen(port, () => console.log(`JobConnect NG API running at http://localhost:${port}`));