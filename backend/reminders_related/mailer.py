"""Send an email: over SMTP, or to the log ("console") for local demos."""
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage

log = logging.getLogger("reminders.mail")


def mail_backend() -> str | None:
    """"console" (print emails), "smtp" (SMTP_HOST is set), or None (email is not configured)."""
    choice = (os.getenv("MAIL_BACKEND") or "").strip().lower()
    if choice == "console":
        return "console"
    if os.getenv("SMTP_HOST"):
        return "smtp"
    return None


def send_email(to: str, subject: str, body: str) -> None:
    backend = mail_backend()
    if backend is None:
        raise RuntimeError("Email is not configured: set SMTP_HOST (or MAIL_BACKEND=console)")

    sender = os.getenv("SMTP_FROM") or os.getenv("SMTP_USERNAME") or "reminders@localhost"
    msg = EmailMessage()
    msg["From"] = sender
    msg["To"] = to
    msg["Subject"] = subject
    msg.set_content(body)

    if backend == "console":
        text = f"\n--- email ---\nTo: {to}\nSubject: {subject}\n\n{body}\n-------------"
        print(text, flush=True)
        log.info("console email to %s: %s", to, subject)
        return

    host = os.environ["SMTP_HOST"]
    port = int(os.getenv("SMTP_PORT") or 587)
    security = (os.getenv("SMTP_SECURITY") or "starttls").strip().lower()  # starttls | ssl | none
    username = os.getenv("SMTP_USERNAME")
    password = os.getenv("SMTP_PASSWORD")
    context = ssl.create_default_context()

    if security == "ssl":
        server = smtplib.SMTP_SSL(host, port, timeout=20, context=context)
    else:
        server = smtplib.SMTP(host, port, timeout=20)
    with server:
        if security == "starttls":
            server.starttls(context=context)
        if username and password:
            server.login(username, password)
        server.send_message(msg)
