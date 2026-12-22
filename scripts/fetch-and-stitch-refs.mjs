#!/usr/bin/env node
/**
 * PickMyView Local Architectural Reference Pipeline
 * 1. Queries Wikimedia Commons MediaWiki API with proper User-Agent & saves attribution in credits.json
 * 2. Downloads high-resolution public stadium reference photos into public/stadium-references/<slug>/
 * 3. Stitches each stadium's photos into 1920x1080 MP4 walkthrough videos + storyboard.png contact sheets
 * 4. Produces a combined master reel: public/stadium-references/all-stadiums-reference.mp4
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import ffmpegStatic from 'ffmpeg-static';

const execFileAsync = promisify(execFile);
const USER_AGENT =
  'PickMyViewArchitecturalRefPipeline/1.0 (https://github.com/pickmyview; architectural-calibration)';

const OUTPUT_ROOT = path.resolve(process.cwd(), 'public/stadium-references');
const MAX_IMAGES_PER_STADIUM = 6;

const STADIUM_QUERIES = [
  {
    slug: 'narendra-modi-stadium',
    name: 'Narendra Modi Stadium, Ahmedabad',
    queries: ['Narendra Modi Stadium', 'Motera Stadium'],
  },
  {
    slug: 'wankhede-stadium',
    name: 'Wankhede Stadium, Mumbai',
    queries: ['Wankhede Stadium'],
  },
  {
    slug: 'm-chinnaswamy-stadium',
    name: 'M. Chinnaswamy Stadium, Bengaluru',
    queries: ['M. Chinnaswamy Stadium', 'Chinnaswamy Stadium'],
  },
  {
    slug: 'eden-gardens',
    name: 'Eden Gardens, Kolkata',
    queries: ['Eden Gardens cricket', 'Eden Gardens Kolkata'],
  },
  {
    slug: 'ma-chidambaram-stadium',
    name: 'M. A. Chidambaram Stadium, Chennai',
    queries: ['M. A. Chidambaram Stadium', 'Chepauk Stadium'],
  },
];

function stripHtml(html = '') {
  return String(html).replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
}

async function queryWikimediaCommons(searchTerm, limit = 16) {
  const url = new URL('https://commons.wikimedia.org/w/api.php');
  url.searchParams.set('action', 'query');
  url.searchParams.set('format', 'json');
  url.searchParams.set('generator', 'search');
  url.searchParams.set('gsrnamespace', '6');
  url.searchParams.set('gsrsearch', `${searchTerm} filetype:bitmap`);
  url.searchParams.set('gsrlimit', String(limit));
  url.searchParams.set('prop', 'imageinfo');
  url.searchParams.set('iiprop', 'url|size|mime|extmetadata');
  url.searchParams.set('iiurlwidth', '1920');

  const { stdout } = await execFileAsync(
    'curl',
    ['-sSL', '--fail', '-A', USER_AGENT, '-H', 'Accept: application/json', url.toString()],
    { maxBuffer: 16 * 1024 * 1024 }
  );
  const data = JSON.parse(stdout);
  const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
  return pages
    .map((p) => {
      const info = p.imageinfo?.[0];
      if (!info) return null;
      const mime = info.mime || '';
      if (!mime.startsWith('image/jpeg') && !mime.startsWith('image/png')) return null;
      if ((info.width || 0) < 700 || (info.height || 0) < 420) return null;
      const titleLower = (p.title || '').toLowerCase();
      // Skip non-stadium maps, logos, portraits, or tickets
      if (
        titleLower.includes('logo') ||
        titleLower.includes('map') ||
        titleLower.includes('ticket') ||
        titleLower.includes('stamp') ||
        titleLower.includes('signature')
      ) {
        return null;
      }
      const meta = info.extmetadata || {};
      return {
        pageId: p.pageid,
        title: p.title,
        downloadUrl: info.thumburl || info.url,
        originalUrl: info.url,
        descriptionUrl: info.descriptionurl,
        width: info.thumbwidth || info.width,
        height: info.thumbheight || info.height,
        mime,
        author: stripHtml(meta.Artist?.value || meta.Credit?.value || 'Wikimedia Commons Contributor'),
        license: stripHtml(meta.LicenseShortName?.value || meta.License?.value || 'Wikimedia Commons License'),
        usageTerms: stripHtml(meta.UsageTerms?.value || ''),
      };
    })
    .filter(Boolean);
}

async function downloadImage(url, destPath) {
  await execFileAsync('curl', ['-sSL', '--fail', '-A', USER_AGENT, '-o', destPath, url], {
    maxBuffer: 32 * 1024 * 1024,
  });
  const stat = await fs.stat(destPath);
  return stat.size;
}

async function runFfmpeg(args) {
  const bin = ffmpegStatic || 'ffmpeg';
  const { stdout, stderr } = await execFileAsync(bin, args, {
    maxBuffer: 32 * 1024 * 1024,
  });
  return { stdout, stderr };
}

async function checkHasDrawtext() {
  try {
    const { stdout } = await runFfmpeg(['-filters']);
    return stdout.includes('drawtext');
  } catch {
    return false;
  }
}

async function stitchStadiumVideoAndStoryboard(stadiumDir, stadiumName, imagePaths, hasDrawtext) {
  const videoOut = path.join(stadiumDir, 'reference-walkthrough.mp4');
  const storyboardOut = path.join(stadiumDir, 'storyboard.png');

  if (imagePaths.length === 0) {
    return { videoOut: null, storyboardOut: null };
  }

  // 1. Build 1920x1080 walkthrough MP4 (3 seconds per image, 0.5s smooth crossfade)
  const inputs = [];
  const filterParts = [];
  const durationPerImage = 3.0;
  const fadeDur = 0.5;
  const safeLabel = stadiumName.replace(/[:'\\]/g, '');

  for (let i = 0; i < imagePaths.length; i++) {
    inputs.push('-loop', '1', '-t', String(durationPerImage), '-i', imagePaths[i]);
    let chain = `[${i}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2:color=#1C1917,setsar=1,fps=30,format=yuv420p`;
    if (hasDrawtext) {
      chain += `,drawbox=x=0:y=ih-72:w=iw:h=72:color=0x1C1917@0.82:t=fill,drawtext=text='${safeLabel} | Ref ${i + 1}/${imagePaths.length}':fontcolor=0xEAE5DC:fontsize=28:x=40:y=h-48`;
    }
    chain += `[v${i}]`;
    filterParts.push(chain);
  }

  let finalLabel = 'v0';
  if (imagePaths.length > 1) {
    let prev = 'v0';
    for (let i = 1; i < imagePaths.length; i++) {
      const offset = (i * (durationPerImage - fadeDur)).toFixed(2);
      const out = i === imagePaths.length - 1 ? 'vout' : `xf${i}`;
      filterParts.push(
        `[${prev}][v${i}]xfade=transition=fade:duration=${fadeDur}:offset=${offset}[${out}]`
      );
      prev = out;
    }
    finalLabel = 'vout';
  }

  await runFfmpeg([
    '-y',
    ...inputs,
    '-filter_complex',
    filterParts.join(';'),
    '-map',
    `[${finalLabel}]`,
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    '-preset',
    'veryfast',
    '-crf',
    '23',
    videoOut,
  ]);

  // 2. Build contact-sheet storyboard.png (3x2 grid for up to 6 images, 640x360 per tile -> 1920x720)
  const cols = Math.min(3, imagePaths.length);
  const rows = Math.ceil(imagePaths.length / cols);
  const sbInputs = [];
  const sbFilters = [];
  for (let i = 0; i < imagePaths.length; i++) {
    sbInputs.push('-i', imagePaths[i]);
    sbFilters.push(
      `[${i}:v]scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2:color=#1C1917,setsar=1[t${i}]`
    );
  }
  const concatInputs = imagePaths.map((_, i) => `[t${i}]`).join('');
  sbFilters.push(`${concatInputs}concat=n=${imagePaths.length}:v=1:a=0,tile=${cols}x${rows}:padding=8:margin=8:color=#1C1917[sb]`);

  await runFfmpeg([
    '-y',
    ...sbInputs,
    '-filter_complex',
    sbFilters.join(';'),
    '-map',
    '[sb]',
    '-frames:v',
    '1',
    storyboardOut,
  ]);

  return { videoOut, storyboardOut };
}

async function main() {
  await fs.mkdir(OUTPUT_ROOT, { recursive: true });
  const hasDrawtext = await checkHasDrawtext();
  console.log(`Using ffmpeg binary: ${ffmpegStatic || 'system ffmpeg'} | drawtext: ${hasDrawtext}`);

  const masterCredits = {
    generatedAtIso: new Date().toISOString(),
    source: 'Wikimedia Commons MediaWiki API',
    stadiums: {},
  };

  const stadiumVideoPaths = [];

  for (const stadium of STADIUM_QUERIES) {
    console.log(`\n=== Fetching references for ${stadium.name} (${stadium.slug}) ===`);
    const stadiumDir = path.join(OUTPUT_ROOT, stadium.slug);
    await fs.mkdir(stadiumDir, { recursive: true });

    const seenPageIds = new Set();
    const candidates = [];
    for (const q of stadium.queries) {
      try {
        const results = await queryWikimediaCommons(q, 18);
        for (const item of results) {
          if (!seenPageIds.has(item.pageId)) {
            seenPageIds.add(item.pageId);
            candidates.push(item);
          }
        }
      } catch (err) {
        console.warn(`Query warning for "${q}": ${err.message}`);
      }
      // Polite rate spacing
      await new Promise((r) => setTimeout(r, 250));
    }

    const downloadedPaths = [];
    const credits = [];

    for (const item of candidates) {
      if (downloadedPaths.length >= MAX_IMAGES_PER_STADIUM) break;
      const ext = item.mime.includes('png') ? 'png' : 'jpg';
      const idxStr = String(downloadedPaths.length + 1).padStart(2, '0');
      const fileName = `ref-${idxStr}.${ext}`;
      const destPath = path.join(stadiumDir, fileName);

      try {
        const bytes = await downloadImage(item.downloadUrl, destPath);
        if (bytes < 10000) {
          await fs.unlink(destPath).catch(() => {});
          continue;
        }
        downloadedPaths.push(destPath);
        credits.push({
          fileName,
          title: item.title,
          author: item.author,
          license: item.license,
          sourceUrl: item.descriptionUrl || item.originalUrl,
          width: item.width,
          height: item.height,
        });
        console.log(`  Downloaded ${fileName} (${Math.round(bytes / 1024)} KB) — ${item.title}`);
        await new Promise((r) => setTimeout(r, 200));
      } catch (err) {
        console.warn(`  Skipped ${item.title}: ${err.message}`);
      }
    }

    const creditsPayload = {
      stadiumSlug: stadium.slug,
      stadiumName: stadium.name,
      downloadedCount: credits.length,
      generatedAtIso: new Date().toISOString(),
      images: credits,
    };
    await fs.writeFile(
      path.join(stadiumDir, 'credits.json'),
      JSON.stringify(creditsPayload, null, 2)
    );
    masterCredits.stadiums[stadium.slug] = creditsPayload;

    if (downloadedPaths.length > 0) {
      console.log(`  Stitching ${downloadedPaths.length} photos -> reference-walkthrough.mp4 + storyboard.png...`);
      const { videoOut } = await stitchStadiumVideoAndStoryboard(
        stadiumDir,
        stadium.name,
        downloadedPaths,
        hasDrawtext
      );
      if (videoOut) stadiumVideoPaths.push(videoOut);
    }
  }

  await fs.writeFile(
    path.join(OUTPUT_ROOT, 'credits.json'),
    JSON.stringify(masterCredits, null, 2)
  );

  // Stitch combined master reel: all-stadiums-reference.mp4
  if (stadiumVideoPaths.length > 0) {
    const concatListPath = path.join(OUTPUT_ROOT, 'concat-list.txt');
    const listContent = stadiumVideoPaths
      .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
      .join('\n');
    await fs.writeFile(concatListPath, listContent);

    const masterReelPath = path.join(OUTPUT_ROOT, 'all-stadiums-reference.mp4');
    console.log(`\nStitching master reel (${stadiumVideoPaths.length} stadium videos) -> all-stadiums-reference.mp4...`);
    await runFfmpeg([
      '-y',
      '-f',
      'concat',
      '-safe',
      '0',
      '-i',
      concatListPath,
      '-c',
      'copy',
      '-movflags',
      '+faststart',
      masterReelPath,
    ]);
    await fs.unlink(concatListPath).catch(() => {});
  }

  console.log('\nReference pipeline completed successfully!');
}

main().catch((err) => {
  console.error('Reference pipeline failed:', err);
  process.exit(1);
});
