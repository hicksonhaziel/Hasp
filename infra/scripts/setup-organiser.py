"""Configure the laptop's public organiser test service without printing secrets."""
import getpass
import json
import os
from pathlib import Path
import re
import smtplib
import ssl
import subprocess
import sys
import tempfile
import time
import warnings
from urllib.parse import quote
from urllib.request import urlopen

SETTINGS = Path.home() / ".local/state/hasp-phone/organiser.env"


def prompt():
    client = input("Google Web client ID (Enter to skip): ").strip()
    values = {}
    if client:
        if not re.fullmatch(r"[0-9]+-[a-zA-Z0-9_-]+\.apps\.googleusercontent\.com", client):
            sys.exit("Expected the Web client ID ending in .apps.googleusercontent.com.")
        values["GOOGLE_CLIENT_ID"] = client
    email = input("Gmail sender address (Enter to skip): ").strip().lower()
    if email:
        if not re.fullmatch(r"[a-z0-9.]+@gmail\.com", email):
            sys.exit("Use a personal Gmail sender address for this setup.")
        password = "".join(getpass.getpass("Gmail app password (hidden): ").split())
        if not re.fullmatch("[a-zA-Z0-9]{16}", password):
            sys.exit("Expected a 16-character app password. No settings changed.")
        try:
            with smtplib.SMTP_SSL("smtp.gmail.com", 465, timeout=15,
                                  context=ssl.create_default_context()) as mail:
                mail.login(email, password)
        except smtplib.SMTPAuthenticationError:
            sys.exit("Gmail rejected the app password. Check the account. No settings changed.")
        except OSError:
            sys.exit("Could not verify Gmail over TLS on port 465. No settings changed.")
        print("Gmail accepted the login. No email sent.")
        values.update(SMTP_URL=f"smtps://{quote(email, safe='')}:{password}@smtp.gmail.com:465",
                      SMTP_FROM=f'"Hasp <{email}>"')
    return values


def save(path, values):
    lines = path.read_text().splitlines()
    keep = [line for line in lines if line.partition("=")[0].strip() not in values]
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as out:
        out.write("\n".join(keep + [f"{k}={v}" for k, v in values.items()]) + "\n")
    os.replace(out.name, path)


def main():
    if not sys.stdin.isatty() or not os.isatty(sys.stderr.fileno()):
        sys.exit("Run interactively in a terminal.")
    warnings.simplefilter("error", getpass.GetPassWarning)
    values = prompt()
    if not values:
        return
    save(SETTINGS, values)
    subprocess.run(["systemctl", "--user", "restart", "hasp-organiser-api"], check=True)
    for _ in range(10):
        time.sleep(1)
        try:
            with urlopen("http://127.0.0.1:4182/api/auth/session", timeout=2) as response:
                state = json.load(response)
        except (OSError, ValueError):
            continue
        if ("GOOGLE_CLIENT_ID" not in values or state.get("googleClientId") == values["GOOGLE_CLIENT_ID"]) and (
                "SMTP_URL" not in values or state.get("emailConfigured")):
            print("Settings loaded. Test sign-in at https://hasp-workshops.vercel.app/organiser/login")
            return
    sys.exit("Settings saved. Organiser API has not confirmed them yet.")


if __name__ == "__main__":
    main()
