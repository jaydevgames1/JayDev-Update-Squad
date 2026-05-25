import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET(request, { params }) {
  const { id } = await params;
  const templatesDir = path.join(process.cwd(), 'templates');

  try {
    const files = fs.readdirSync(templatesDir)
      .filter(f => f.endsWith('.html') && f.match(/^(\d+)/) && f.match(/^(\d+)/)[1] === id);

    if (files.length === 0) {
      return NextResponse.json({ error: 'Template not found' }, { status: 404 });
    }

    const html = fs.readFileSync(path.join(templatesDir, files[0]), 'utf-8');
    return NextResponse.json({ html, filename: files[0] });
  } catch (err) {
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}
