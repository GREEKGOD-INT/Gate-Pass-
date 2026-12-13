"""Email the signed pass (QR as an inline image) through SES."""
import html
import io
from datetime import datetime, timedelta, timezone
from email.mime.image import MIMEImage
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

import segno

from passes import credential as cred

IST = timezone(timedelta(hours=5, minutes=30))


def _fmt(ts):
    return datetime.fromtimestamp(int(ts), IST).strftime("%d %b %Y, %I:%M %p IST")


def send_pass_email(ses_client, sender, to_addr, name, pass_item, app_url=""):
    # Approval receipt: credential + KMS signature. The live 20-second code is made on the phone.
    qr_text = cred.build_qr_payload(cred.b64d(pass_item["credential"]), cred.b64d(pass_item["signature"]))
    buf = io.BytesIO()
    segno.make(qr_text, error="m").save(buf, kind="png", scale=5, border=2)

    window = f"{_fmt(pass_item['validFrom'])} to {_fmt(pass_item['validTo'])}"
    kind = "event pass" if pass_item.get("type") == "event" else "out-pass"
    note = (
        "This QR is your approval receipt. The gate also needs a live code from the phone you "
        "registered, so open the Gate Pass app on that phone to show your pass."
    )
    link = f"\nOpen the app: {app_url}" if app_url else ""
    text = f"Hi {name},\n\nYour {kind} is approved.\nValid: {window}\nPass ID: {pass_item['passId']}\n\n{note}{link}\n"
    page = (
        f"<p>Hi {html.escape(name)},</p><p>Your <b>{kind}</b> is approved.</p>"
        f"<p>Valid: <b>{html.escape(window)}</b><br>Pass ID: {html.escape(pass_item['passId'])}</p>"
        f"<p><img src='cid:passqr' alt='Pass QR' width='220'></p><p>{html.escape(note)}</p>"
        + (f"<p><a href='{html.escape(app_url)}'>Open the Gate Pass app</a></p>" if app_url else "")
    )

    msg = MIMEMultipart("related")
    msg["Subject"] = f"Your Gate Pass {kind} is approved"
    msg["From"] = sender
    msg["To"] = to_addr
    body = MIMEMultipart("alternative")
    body.attach(MIMEText(text, "plain", "utf-8"))
    body.attach(MIMEText(page, "html", "utf-8"))
    msg.attach(body)
    image = MIMEImage(buf.getvalue(), _subtype="png")
    image.add_header("Content-ID", "<passqr>")
    image.add_header("Content-Disposition", "inline", filename="gatepass.png")
    msg.attach(image)

    ses_client.send_raw_email(Source=sender, Destinations=[to_addr], RawMessage={"Data": msg.as_bytes()})
