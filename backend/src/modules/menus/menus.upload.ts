// Pengunggah foto menu. Tugasnya: menerima satu file foto (JPG/PNG/WebP/GIF),
// mengecilkannya supaya ukurannya tidak berlebihan (maksimal 800 piksel) dan
// menyeragamkan formatnya, lalu menyimpannya ke folder foto menu. Nama file
// dibuat dari nama menu supaya rapi dan tidak saling menimpa.

import type { Request, Response, NextFunction, RequestHandler } from 'express';
import multer, { MulterError } from 'multer';
import sharp from 'sharp';
import path from 'path';
import fs from 'fs/promises';
import { asyncHandler } from '../../utils/asyncHandler';
import { AppError } from '../../utils/errors';
import { sendSuccess } from '../../utils/response';

// Batas ukuran file foto yang boleh diunggah: 5 MB.
const MAX_FILE_SIZE = 5 * 1024 * 1024;
// Jenis file foto yang diizinkan.
const ALLOWED_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
]);

// Folder tempat menyimpan foto menu, mengikuti lokasi foto-foto menu yang sudah ada.
const UPLOAD_DIR = path.resolve(process.cwd(), '../frontend/public/menu');

// Pastikan folder fotonya ada sejak awal. Kalau gagal dibuat di sini, dibiarkan
// dulu — nanti saat unggah pertama, error-nya akan muncul dengan jelas.
fs.mkdir(UPLOAD_DIR, { recursive: true }).catch(() => {
  // Sengaja dibiarkan: kegagalan akan ketahuan jelas saat unggah pertama.
});

// Atur penerima file: foto ditampung sementara di memori dulu, supaya langsung
// bisa dikecilkan sebelum disimpan ke folder.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_SIZE },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_MIME.has(file.mimetype.toLowerCase())) {
      cb(null, true);
    } else {
      cb(
        new AppError(
          `Format file tidak didukung (${file.mimetype}). Gunakan JPG, PNG, WebP, atau GIF.`,
          400,
        ),
      );
    }
  },
});

// Penerima file foto (mengambil satu file dari kolom bernama "file"). Kalau
// gagal — misalnya fotonya kebesaran — pesan errornya diubah jadi pesan yang
// mudah dimengerti, bukan pesan teknis.
export const uploadMiddleware: RequestHandler = (req, res, next) => {
  const single = upload.single('file');
  single(req, res, (err) => {
    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        return next(new AppError('Ukuran file melebihi 5MB', 400));
      }
      return next(new AppError(`Upload gagal: ${err.message}`, 400));
    }
    if (err) return next(err);
    next();
  });
};

// Mengubah teks jadi bentuk aman untuk nama file (huruf kecil, spasi & tanda
// baca jadi tanda hubung). Mengembalikan "menu" kalau hasilnya kosong.
function slugify(text: string): string {
  return (
    text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'menu'
  );
}

// Menyimpan foto menu yang diunggah, lalu memberi tahu layar alamat fotonya.
export const handleUploadImage = asyncHandler(async (req: Request, res: Response) => {
  // Tidak ada file yang dikirim -> tolak dengan pesan jelas.
  if (!req.file) {
    throw new AppError('File foto wajib di-upload (field: file)', 400);
  }

  const nameInput = typeof req.body.name === 'string' ? req.body.name : '';
  const slug = slugify(nameInput || `menu-${Date.now()}`);
  const filename = `${slug}-${Date.now()}.webp`;
  const targetPath = path.join(UPLOAD_DIR, filename);

  try {
    await sharp(req.file.buffer)
      .rotate() // betulkan arah foto (foto dari HP sering miring/terputar)
      .resize(800, 800, { fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 80 })
      .toFile(targetPath);
  } catch {
    // Filenya bukan gambar yang bisa diproses -> tolak dengan pesan jelas.
    throw new AppError(
      'Gagal memproses gambar. Pastikan file adalah gambar yang valid.',
      400,
    );
  }

  // Mengembalikan: alamat foto yang sudah tersimpan, supaya layar bisa memakainya.
  sendSuccess(res, { imageUrl: `/menu/${filename}` }, 'Foto berhasil diunggah');
});
