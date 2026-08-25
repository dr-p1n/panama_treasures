export const runtime = 'edge';

const MAX_PHOTOS = 3;
const MAX_PHOTO_SIZE_BYTES = 10 * 1024 * 1024;
const TO_EMAIL = 'darioberbeyc@panamatreasures.com';
const FROM_EMAIL = 'Panama Treasures <appraisals@panamatreasures.com>';

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function arrayBufferToBase64(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export async function POST(request: Request) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) {
    return Response.json(
      { success: false, message: 'Server email is not configured.' },
      { status: 500 }
    );
  }

  const formData = await request.formData();

  const itemType = String(formData.get('item_type') || '');
  const condition = String(formData.get('condition') || '');
  const description = String(formData.get('description') || '');
  const name = String(formData.get('name') || '');
  const email = String(formData.get('email') || '');
  const phone = String(formData.get('phone') || '');

  if (!itemType || !condition || !description || !name || !email) {
    return Response.json(
      { success: false, message: 'Missing required fields.' },
      { status: 400 }
    );
  }

  const photos = formData
    .getAll('photos')
    .filter((entry): entry is File => entry instanceof File && entry.size > 0)
    .slice(0, MAX_PHOTOS);

  if (photos.some((photo) => photo.size > MAX_PHOTO_SIZE_BYTES)) {
    return Response.json(
      { success: false, message: 'Each photo must be under 10MB.' },
      { status: 400 }
    );
  }

  const attachments = await Promise.all(
    photos.map(async (photo) => ({
      filename: photo.name || 'photo.jpg',
      content: arrayBufferToBase64(await photo.arrayBuffer()),
    }))
  );

  const html = `
    <h2>New appraisal request — Panama Treasures</h2>
    <p><strong>Item type:</strong> ${escapeHtml(itemType)}</p>
    <p><strong>Condition:</strong> ${escapeHtml(condition)}</p>
    <p><strong>Description:</strong><br>${escapeHtml(description).replace(/\n/g, '<br>')}</p>
    <hr>
    <p><strong>Name:</strong> ${escapeHtml(name)}</p>
    <p><strong>Email:</strong> ${escapeHtml(email)}</p>
    <p><strong>Phone:</strong> ${escapeHtml(phone)}</p>
    <p><strong>Photos attached:</strong> ${photos.length}</p>
  `;

  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: FROM_EMAIL,
      to: TO_EMAIL,
      reply_to: email,
      subject: `New appraisal request from ${name}`,
      html,
      attachments,
    }),
  });

  if (!res.ok) {
    return Response.json(
      { success: false, message: 'Email provider rejected the request.' },
      { status: 502 }
    );
  }

  return Response.json({ success: true });
}
