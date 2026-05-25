import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export async function GET() {
  const templatesDir = path.join(process.cwd(), 'templates');

  try {
    const files = fs.readdirSync(templatesDir)
      .filter(f => f.endsWith('.html'))
      .sort();

    const templates = files.map(file => {
      const numMatch = file.match(/^(\d+)/);
      const num = numMatch ? numMatch[1] : file;
      const name = file
        .replace(/^\d+-/, '')
        .replace('.html', '')
        .replace(/-/g, ' ');
      return {
        id: num,
        filename: file,
        name: name.charAt(0).toUpperCase() + name.slice(1),
      };
    });

    return NextResponse.json({ templates });
  } catch {
    return NextResponse.json({ templates: [] });
  }
}
