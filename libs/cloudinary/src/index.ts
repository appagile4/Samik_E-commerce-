import { BadRequestException, Global, Injectable, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary } from 'cloudinary';

export type MediaVisibility = 'PUBLIC' | 'PRIVATE_KYC';

export interface SignedUploadParams {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  accessMode?: string;
  type: 'upload' | 'authenticated';
  allowedFormats: string[];
  maxFileSizeBytes: number;
}

const PUBLIC_FORMATS = ['jpg', 'jpeg', 'png', 'webp', 'avif', 'heic', 'mp4'];
const PRIVATE_DOC_FORMATS = ['jpg', 'jpeg', 'png', 'pdf', 'webp'];

@Injectable()
export class CloudinaryService {
  private readonly cloudName: string;
  private readonly apiKey: string;
  private readonly apiSecret: string;
  private readonly publicFolder: string;
  private readonly privateFolder: string;

  constructor(private readonly configService: ConfigService) {
    this.cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME', '');
    this.apiKey = this.configService.get<string>('CLOUDINARY_API_KEY', '');
    this.apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET', '');
    this.publicFolder = this.configService.get<string>(
      'CLOUDINARY_PUBLIC_FOLDER',
      'shopixo/public',
    );
    this.privateFolder = this.configService.get<string>(
      'CLOUDINARY_PRIVATE_FOLDER',
      'shopixo/kyc-documents',
    );

    if (this.cloudName && this.apiKey && this.apiSecret) {
      cloudinary.config({
        cloud_name: this.cloudName,
        api_key: this.apiKey,
        api_secret: this.apiSecret,
        secure: true,
      });
    }
  }

  private assertConfigured() {
    if (
      !this.cloudName ||
      !this.apiKey ||
      !this.apiSecret ||
      this.cloudName.startsWith('example_')
    ) {
      throw new BadRequestException({
        message: 'Cloudinary credentials are not configured',
        errorCode: 'MEDIA_PROVIDER_NOT_CONFIGURED',
      });
    }
  }

  validateUploadRequest(mimeType: string, sizeBytes: number, visibility: MediaVisibility): void {
    const maxBytes = visibility === 'PRIVATE_KYC' ? 10 * 1024 * 1024 : 15 * 1024 * 1024;
    if (sizeBytes <= 0 || sizeBytes > maxBytes) {
      throw new BadRequestException({
        message: `File size must be between 1 byte and ${maxBytes / (1024 * 1024)} MB`,
        errorCode: 'INVALID_FILE_SIZE',
      });
    }
    const allowedMimes =
      visibility === 'PRIVATE_KYC'
        ? ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'application/pdf']
        : ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif', 'video/mp4'];
    if (!allowedMimes.includes(mimeType.toLowerCase())) {
      throw new BadRequestException({
        message: `Unsupported MIME type: ${mimeType}`,
        errorCode: 'INVALID_FILE_MIME_TYPE',
      });
    }
  }

  createSignedUploadParams(subFolder: string, visibility: MediaVisibility): SignedUploadParams {
    this.assertConfigured();
    const timestamp = Math.floor(Date.now() / 1000);
    const baseFolder = visibility === 'PRIVATE_KYC' ? this.privateFolder : this.publicFolder;
    const cleanSub = subFolder.replace(/[^a-zA-Z0-9/_-]/g, '');
    const folder = cleanSub ? `${baseFolder}/${cleanSub}` : baseFolder;
    const type: 'upload' | 'authenticated' =
      visibility === 'PRIVATE_KYC' ? 'authenticated' : 'upload';

    const paramsToSign: Record<string, string | number> = {
      timestamp,
      folder,
      type,
    };
    const signature = cloudinary.utils.api_sign_request(paramsToSign, this.apiSecret);

    return {
      cloudName: this.cloudName,
      apiKey: this.apiKey,
      timestamp,
      signature,
      folder,
      type,
      allowedFormats: visibility === 'PRIVATE_KYC' ? PRIVATE_DOC_FORMATS : PUBLIC_FORMATS,
      maxFileSizeBytes: visibility === 'PRIVATE_KYC' ? 10 * 1024 * 1024 : 15 * 1024 * 1024,
    };
  }

  createSignedPrivateDownloadUrl(publicId: string, expiresInSeconds = 300): string {
    this.assertConfigured();
    const expiresAt = Math.floor(Date.now() / 1000) + expiresInSeconds;
    return cloudinary.url(publicId, {
      type: 'authenticated',
      sign_url: true,
      expires_at: expiresAt,
      secure: true,
    });
  }

  async deleteAsset(publicId: string, resourceType: 'image' | 'video' | 'raw' = 'image') {
    this.assertConfigured();
    return cloudinary.uploader.destroy(publicId, { resource_type: resourceType, invalidate: true });
  }
}

@Global()
@Module({
  providers: [CloudinaryService],
  exports: [CloudinaryService],
})
export class CloudinaryModule {}
