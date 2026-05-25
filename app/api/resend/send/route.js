import { NextResponse } from 'next/server';
import { SignJWT } from 'jose';

export async function POST(request) {
  const { email, subject, html, apiKey, jwtSecret } = await request.json();

  if (!apiKey || !email || !subject || !html) {
    return NextResponse.json({ error: 'Missing required fields: email, subject, html, apiKey' }, { status: 400 });
  }

  // Generate HS256 JWT for unsubscribe link (server-side, never exposes jwtSecret to browser)
  let unsubscribeUrl = 'https://jaydev.games/unsubscribe?token=NO_SECRET_SET';
  if (jwtSecret) {
    try {
      const secret = new TextEncoder().encode(jwtSecret);
      const token = await new SignJWT({ email, type: 'unsubscribe' })
        .setProtectedHeader({ alg: 'HS256' })
        .sign(secret);
      unsubscribeUrl = `https://jaydev.games/unsubscribe?token=${token}`;
    } catch (err) {
      console.error('JWT signing failed:', err.message);
    }
  }

  // Inject unsubscribe URL into the template HTML
  const finalHtml = html.replace(/\{\{UNSUBSCRIBE_URL\}\}/g, unsubscribeUrl);

  // Send via Resend
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: 'JayDev Games <noreply@jaydev.games>',
      to: [email],
      subject,
      html: finalHtml,
    }),
  });

  const data = await res.json();

  if (!res.ok) {
    return NextResponse.json({ error: data }, { status: res.status });
  }

  return NextResponse.json(data);
}
