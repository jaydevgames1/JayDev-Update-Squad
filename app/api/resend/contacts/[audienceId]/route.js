import { NextResponse } from 'next/server';

export async function GET(request, { params }) {
  const { audienceId } = await params;
  const apiKey = request.headers.get('x-api-key');

  if (!apiKey) {
    return NextResponse.json({ error: 'API key required' }, { status: 401 });
  }

  const res = await fetch(
    `https://api.resend.com/audiences/${audienceId}/contacts?limit=100`,
    {
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
    }
  );

  const data = await res.json();
  return NextResponse.json(data, { status: res.status });
}
