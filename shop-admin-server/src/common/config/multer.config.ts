import { diskStorage } from 'multer';
import { dirname, extname, join } from 'path';
import { existsSync, mkdirSync } from 'fs';
import { HttpException, HttpStatus } from '@nestjs/common';

// 锚定 dist/main.js 所在目录的上一级（即项目根），与 ServeStaticModule 的 rootPath 保持一致；
// 不用 process.cwd()，避免从不同工作目录启动后端时图片存到错误位置
const uploadDir = join(dirname(process.argv[1] || process.cwd()), '..', 'uploads');

if (!existsSync(uploadDir)) {
  mkdirSync(uploadDir, { recursive: true });
}

export const multerConfig = {
  storage: diskStorage({
    destination: (req, file, cb) => {
      const date = new Date();
      const year = date.getFullYear();
      const month = String(date.getMonth() + 1).padStart(2, '0');
      const day = String(date.getDate()).padStart(2, '0');
      const dayDir = join(uploadDir, String(year), month, day);

      if (!existsSync(dayDir)) {
        mkdirSync(dayDir, { recursive: true });
      }
      cb(null, dayDir);
    },
    filename: (req, file, cb) => {
      const randomName = Array(32)
        .fill(null)
        .map(() => Math.round(Math.random() * 16).toString(16))
        .join('');
      cb(null, `${randomName}${extname(file.originalname)}`);
    },
  }),
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      'image/jpeg',
      'image/png',
      'image/gif',
      'image/webp',
      'image/bmp',
    ];
    // eslint-disable-next-line @typescript-eslint/no-unsafe-argument, @typescript-eslint/no-unsafe-member-access
    if (!allowedTypes.includes(file.mimetype)) {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-return, @typescript-eslint/no-unsafe-call
      return cb(
        new HttpException(
          '不支持的文件类型，仅支持图片格式',
          HttpStatus.BAD_REQUEST,
        ),
        false,
      );
    }
    // eslint-disable-next-line @typescript-eslint/no-unsafe-call
    cb(null, true);
  },
  limits: {
    fileSize: 5 * 1024 * 1024,
  },
};

export const getFileUrl = (filename: string): string => {
  return `/uploads/${filename}`;
};

export const getFilePath = (filename: string): string => {
  return join(uploadDir, filename);
};
