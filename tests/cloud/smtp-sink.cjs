// Test-only SMTP sink standing in for Resend: accepts AUTH PLAIN/LOGIN (any credentials) and appends each message to mail.jsonl.
const { SMTPServer } = require("smtp-server");
const { simpleParser } = require("mailparser");
const fs = require("fs");
const OUT = (process.env.HARNESS_DIR ?? require("path").resolve(__dirname, "../../test-results/cloud")) + "/mail.jsonl";
new SMTPServer({
  authOptional: true, disabledCommands: ["STARTTLS"], logger: false,
  onAuth(auth, _s, cb) { cb(null, { user: auth.username }); },
  onData(stream, session, cb) {
    simpleParser(stream).then((m) => {
      fs.appendFileSync(OUT, JSON.stringify({ at: new Date().toISOString(), user: session.user ?? null, to: m.to?.text, subject: m.subject, attachments: (m.attachments || []).map((a) => `${a.filename}:${a.size}`) }) + "\n");
      cb();
    }).catch(cb);
  },
}).listen(2525, "127.0.0.1", () => console.log("smtp sink on 2525"));
