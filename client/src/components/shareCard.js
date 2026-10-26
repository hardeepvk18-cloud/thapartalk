// Renders a post as a 1080x1350 image (WhatsApp / Instagram story friendly) and shares it.
// Every share is a branded ad for the platform, so this is a growth feature, not decoration.

function wrap(ctx, text, maxWidth, maxLines) {
  const words = text.replace(/\s+/g, ' ').trim().split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = word;
      if (lines.length === maxLines) break;
    } else line = test;
  }
  if (lines.length < maxLines && line) lines.push(line);
  const consumed = lines.join(' ').length;
  if (consumed < text.replace(/\s+/g, ' ').trim().length) {
    let last = lines[lines.length - 1];
    while (ctx.measureText(`${last}…`).width > maxWidth && last.length) last = last.slice(0, -1);
    lines[lines.length - 1] = `${last}…`;
  }
  return lines;
}

async function render(post, space, appName) {
  const W = 1080;
  const H = 1350;
  const pad = 96;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  await document.fonts?.ready;

  ctx.fillStyle = '#141832';
  ctx.fillRect(0, 0, W, H);

  // The moon mark, top-left.
  ctx.fillStyle = '#FFB547';
  ctx.beginPath();
  ctx.arc(pad + 30, 130, 30, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#141832';
  ctx.beginPath();
  ctx.arc(pad + 46, 118, 26, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ECE9F7';
  ctx.font = '700 44px "Bricolage Grotesque Variable", system-ui, sans-serif';
  ctx.textBaseline = 'middle';
  ctx.fillText(appName, pad + 80, 132);

  ctx.fillStyle = '#A7A9C9';
  ctx.font = '500 36px "Instrument Sans Variable", system-ui, sans-serif';
  ctx.fillText(`${space.icon} ${space.name}${post.isGhost ? '   👻 Anonymous' : ''}`, pad, 250);

  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#ECE9F7';
  ctx.font = '700 76px "Bricolage Grotesque Variable", system-ui, sans-serif';
  const titleLines = wrap(ctx, post.title, W - pad * 2, 6);
  let y = 380;
  for (const l of titleLines) {
    ctx.fillText(l, pad, y);
    y += 92;
  }

  let excerpt = post.body;
  if (post.poll) {
    const total = post.poll.totalVotes || 1;
    excerpt = post.poll.options.map((o) => `${o.text} — ${Math.round((o.votes / total) * 100)}%`).join('\n');
  }
  if (excerpt) {
    ctx.fillStyle = '#C9CAE3';
    ctx.font = '400 42px "Instrument Sans Variable", system-ui, sans-serif';
    y += 30;
    const room = Math.max(1, Math.floor((H - 260 - y) / 60));
    for (const para of excerpt.split('\n').filter(Boolean)) {
      for (const l of wrap(ctx, para, W - pad * 2, room)) {
        if (y > H - 260) break;
        ctx.fillText(l, pad, y);
        y += 60;
      }
    }
  }

  ctx.fillStyle = '#FFB547';
  ctx.font = '700 48px "Bricolage Grotesque Variable", system-ui, sans-serif';
  ctx.fillText(`▲ ${post.score}`, pad, H - 150);
  ctx.fillStyle = '#A7A9C9';
  ctx.font = '500 40px "Instrument Sans Variable", system-ui, sans-serif';
  ctx.fillText(`${post.commentCount} comments`, pad + 230, H - 150);
  ctx.fillText(`Join with your college email at ${location.host}`, pad, H - 80);

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

/** Returns 'shared' | 'cancelled' | 'downloaded'. */
export async function sharePost(post, space, appName) {
  const blob = await render(post, space, appName);
  const url = `${location.origin}/p/${post.id}`;
  const file = new File([blob], `${appName.toLowerCase()}-post.png`, { type: 'image/png' });

  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text: `${post.title}\n${url}` });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    /* clipboard can be blocked; the image download still worked */
  }
  return 'downloaded';
}

async function deliver(blob, filename, text) {
  const file = new File([blob], filename, { type: 'image/png' });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if (e.name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  return 'downloaded';
}

/** The weekly recap as a story-sized image: the thing people post on Instagram on Sunday night. */
export async function shareWrapped(w, appName) {
  const W = 1080;
  const H = 1920;
  const pad = 90;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  await document.fonts?.ready;
  const display = '"Bricolage Grotesque Variable", system-ui, sans-serif';
  const body = '"Instrument Sans Variable", system-ui, sans-serif';

  ctx.fillStyle = '#141832';
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#FFB547';
  ctx.font = `700 40px ${body}`;
  ctx.fillText(`${appName} · this week`, pad, 150);
  ctx.fillStyle = '#ECE9F7';
  ctx.font = `800 110px ${display}`;
  ctx.fillText('Campus', pad, 290);
  ctx.fillText('Wrapped', pad, 400);

  ctx.fillStyle = '#A7A9C9';
  ctx.font = `500 42px ${body}`;
  ctx.fillText(`${w.numbers.posts} posts  ·  ${w.numbers.comments} comments  ·  ${w.numbers.newMembers} new members`, pad, 490);

  let y = 600;
  const section = (label, title, sub) => {
    if (!title) return;
    ctx.fillStyle = '#FFB547';
    ctx.font = `700 34px ${body}`;
    ctx.fillText(label, pad, y);
    y += 64;
    ctx.fillStyle = '#ECE9F7';
    ctx.font = `700 54px ${display}`;
    for (const line of wrap(ctx, title, W - pad * 2, 3)) {
      ctx.fillText(line, pad, y);
      y += 66;
    }
    if (sub) {
      ctx.fillStyle = '#A7A9C9';
      ctx.font = `500 36px ${body}`;
      ctx.fillText(sub, pad, y + 4);
      y += 50;
    }
    y += 56;
  };

  if (w.topPost) section('TOP POST', w.topPost.title, `▲ ${w.topPost.score} upvotes`);
  if (w.mostDiscussed) section('MOST DEBATED', w.mostDiscussed.title, `${w.mostDiscussed.commentCount} comments`);
  if (w.topQuestion) {
    const q = w.topQuestion;
    const win = q.options.reduce((a, b) => (b.votes > a.votes ? b : a));
    const pct = q.totalVotes ? Math.round((win.votes / q.totalVotes) * 100) : 0;
    section('CAMPUS SAID', q.question, `“${win.text}” — ${pct}% of ${q.totalVotes} votes`);
  }
  if (w.hostels?.length) section('HOSTEL OF THE WEEK', `🏆 ${w.hostels[0].hostel}`, `${w.hostels[0].points} points`);

  ctx.fillStyle = '#A7A9C9';
  ctx.font = `500 38px ${body}`;
  ctx.fillText(`Join with your college email at ${location.host}`, pad, H - 110);

  const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
  return deliver(blob, `${appName.toLowerCase()}-wrapped.png`, `This week on ${appName}: ${location.origin}/wrapped`);
}
