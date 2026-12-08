import {
  BadRequestException,
  Controller,
  Get,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiBearerAuth, ApiConsumes, ApiOperation, ApiTags } from '@nestjs/swagger';
import * as crypto from 'crypto';
import * as fs from 'fs/promises';
import * as path from 'path';
import { Response } from 'express';
import { PrismaService } from '../prisma/prisma.module';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CurrentUser, JwtUserPayload } from '../auth/current-user.decorator';
import { VaultMemberGuard } from '../../common/guards/vault-member.guard';

export interface UploadedReceiptFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};

@Injectable()
export class AttachmentsService {
  private readonly baseUploadDir = path.resolve(process.cwd(), 'uploads', 'receipts');

  constructor(private readonly prisma: PrismaService) {}

  async storeReceipt(
    vaultId: string,
    userId: string,
    file: UploadedReceiptFile | undefined,
  ) {
    if (!file || !file.buffer || file.size <= 0) {
      throw new BadRequestException({
        code: 'ATTACHMENT_REQUIRED',
        message: 'Vui lòng chọn tệp hóa đơn/chứng từ hợp lệ.',
      });
    }
    if (file.size > MAX_ATTACHMENT_BYTES) {
      throw new BadRequestException({
        code: 'ATTACHMENT_TOO_LARGE',
        message: 'Kích thước tệp đính kèm không được vượt quá 5 MB.',
      });
    }
    const ext = ALLOWED_MIME_TO_EXT[file.mimetype.toLowerCase()];
    if (!ext) {
      throw new BadRequestException({
        code: 'INVALID_ATTACHMENT_MIME',
        message: 'Chỉ hỗ trợ ảnh JPEG, PNG, WebP hoặc tài liệu PDF.',
      });
    }

    await fs.mkdir(this.baseUploadDir, { recursive: true });
    const id = crypto.randomUUID();
    const storedFilename = `${id}.${ext}`;
    const fullPath = path.resolve(this.baseUploadDir, storedFilename);
    if (!fullPath.startsWith(this.baseUploadDir)) {
      throw new BadRequestException({ code: 'INVALID_FILE_PATH', message: 'Đường dẫn tệp không hợp lệ.' });
    }

    await fs.writeFile(fullPath, file.buffer);

    const safeOriginal = path.basename(file.originalname || storedFilename).slice(0, 200);
    const created = await this.prisma.vaultAttachment.create({
      data: {
        id,
        vaultId,
        uploadedByUserId: userId,
        originalFilename: safeOriginal,
        storedFilename,
        mimeType: file.mimetype.toLowerCase(),
        sizeBytes: file.size,
      },
    });

    return {
      attachmentId: created.id,
      originalFilename: created.originalFilename,
      mimeType: created.mimeType,
      sizeBytes: created.sizeBytes,
      downloadPath: `/vaults/${vaultId}/attachments/${created.id}`,
      createdAt: created.createdAt,
    };
  }

  async readAttachmentForVault(vaultId: string, attachmentId: string) {
    const rec = await this.prisma.vaultAttachment.findUnique({
      where: { id: attachmentId },
    });
    if (!rec || rec.vaultId !== vaultId) {
      throw new NotFoundException({
        code: 'ATTACHMENT_NOT_FOUND',
        message: 'Không tìm thấy chứng từ trong quỹ gia đình này.',
      });
    }
    const safeName = path.basename(rec.storedFilename);
    const fullPath = path.resolve(this.baseUploadDir, safeName);
    if (!fullPath.startsWith(this.baseUploadDir)) {
      throw new NotFoundException({ code: 'ATTACHMENT_NOT_FOUND', message: 'Không tìm thấy chứng từ.' });
    }
    const bytes = await fs.readFile(fullPath).catch(() => null);
    if (!bytes) {
      throw new NotFoundException({
        code: 'ATTACHMENT_FILE_MISSING',
        message: 'Tệp chứng từ không còn tồn tại trên bộ nhớ.',
      });
    }
    return { record: rec, bytes };
  }
}

@ApiTags('Attachments')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, VaultMemberGuard)
@Controller('vaults/:vaultId/attachments')
export class AttachmentsController {
  constructor(private readonly attachmentsService: AttachmentsService) {}

  @Post()
  @ApiConsumes('multipart/form-data')
  @ApiOperation({ summary: 'Upload local receipt image/PDF (<= 5MB) bound to vault' })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_ATTACHMENT_BYTES },
    }),
  )
  upload(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @CurrentUser() user: JwtUserPayload,
    @UploadedFile() file: UploadedReceiptFile | undefined,
  ) {
    return this.attachmentsService.storeReceipt(vaultId, user.sub, file);
  }

  @Get(':attachmentId')
  @ApiOperation({ summary: 'Download receipt attachment (strict vault-isolation check)' })
  async download(
    @Param('vaultId', ParseUUIDPipe) vaultId: string,
    @Param('attachmentId', ParseUUIDPipe) attachmentId: string,
    @Res() res: Response,
  ) {
    const { record, bytes } = await this.attachmentsService.readAttachmentForVault(
      vaultId,
      attachmentId,
    );
    res.setHeader('Content-Type', record.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(record.originalFilename)}"`,
    );
    res.send(bytes);
  }
}

@Module({
  controllers: [AttachmentsController],
  providers: [AttachmentsService],
  exports: [AttachmentsService],
})
export class AttachmentsModule {}

