import * as ImagePicker from 'expo-image-picker';
import { Platform } from 'react-native';
import { deliveryApi, type SignedUploadGrant } from '@/store/deliveryApi';
import { store } from '@/store/store';

export interface PickedImageFile {
  uri: string;
  mimeType: string;
  fileName: string;
  fileSize?: number;
}

export async function pickImageAsset(source: 'camera' | 'gallery'): Promise<PickedImageFile | null> {
  if (source === 'camera') {
    const camPerm = await ImagePicker.requestCameraPermissionsAsync();
    if (!camPerm.granted) {
      throw new Error('Camera permission is required to capture photos.');
    }
    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ['images'],
      quality: 0.78,
      allowsEditing: true,
    });
    if (result.canceled || !result.assets?.[0]) return null;
    const asset = result.assets[0];
    return {
      uri: asset.uri,
      mimeType: asset.mimeType || 'image/jpeg',
      fileName: asset.fileName || `photo_${Date.now()}.jpg`,
      fileSize: asset.fileSize,
    };
  }

  const libPerm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!libPerm.granted) {
    throw new Error('Photo library permission is required to select documents.');
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    quality: 0.78,
    allowsEditing: true,
  });
  if (result.canceled || !result.assets?.[0]) return null;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    mimeType: asset.mimeType || 'image/jpeg',
    fileName: asset.fileName || `upload_${Date.now()}.jpg`,
    fileSize: asset.fileSize,
  };
}

async function uploadToCloudinaryWithGrant(
  file: PickedImageFile,
  grant: SignedUploadGrant,
): Promise<{ publicId: string; secureUrl: string; originalFileName: string }> {
  const endpoint =
    grant.uploadUrl ||
    `https://api.cloudinary.com/v1_1/${grant.cloudName}/auto/upload`;

  const formData = new FormData();
  if (Platform.OS === 'web') {
    const blobResp = await fetch(file.uri);
    const blob = await blobResp.blob();
    formData.append('file', blob, file.fileName);
  } else {
    formData.append('file', {
      uri: file.uri,
      type: file.mimeType,
      name: file.fileName,
    } as unknown as Blob);
  }

  formData.append('api_key', grant.apiKey);
  formData.append('timestamp', String(grant.timestamp));
  formData.append('signature', grant.signature);
  formData.append('folder', grant.folder);
  if (grant.type) {
    formData.append('type', grant.type);
  }

  const uploadResponse = await fetch(endpoint, {
    method: 'POST',
    body: formData,
  });
  const uploadJson = (await uploadResponse.json()) as {
    public_id?: string;
    secure_url?: string;
    error?: { message?: string };
  };

  if (!uploadResponse.ok || !uploadJson.public_id || !uploadJson.secure_url) {
    throw new Error(uploadJson.error?.message || 'Document upload failed on Cloudinary.');
  }

  return {
    publicId: uploadJson.public_id,
    secureUrl: uploadJson.secure_url,
    originalFileName: file.fileName,
  };
}

export async function uploadPrivateKycDocument(
  docType: string,
  file: PickedImageFile,
): Promise<{ publicId: string; secureUrl: string; originalFileName: string }> {
  const grant = await store
    .dispatch(
      deliveryApi.endpoints.requestSignedDocUpload.initiate({
        docType,
        mimeType: file.mimeType,
        sizeBytes: file.fileSize,
      }),
    )
    .unwrap();

  return uploadToCloudinaryWithGrant(file, grant);
}

export async function uploadSupportOrProofMedia(
  file: PickedImageFile,
): Promise<{ publicId: string; secureUrl: string; originalFileName: string }> {
  const grant = await store
    .dispatch(
      deliveryApi.endpoints.requestSupportMediaUpload.initiate({
        mimeType: file.mimeType,
        fileName: file.fileName,
      }),
    )
    .unwrap();

  return uploadToCloudinaryWithGrant(file, grant);
}
