import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { BackendRequest } from '@shenbi/im/types';
import { fileHeaders, resolveFileUrl, rows, type FilePayload } from './model';
import { chatText } from './strings';

export interface PickedFile {
  uri: string;
  name: string;
  type: string;
  size?: number;
}
export async function pickAttachment(image: boolean): Promise<PickedFile | undefined> {
  if (image) {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) throw new Error(chatText('photoPermission'));
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 1,
    });
    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    return {
      uri: asset.uri,
      name: asset.fileName || 'image.jpg',
      type: asset.mimeType || 'image/jpeg',
      size: asset.fileSize,
    };
  }
  const result = await DocumentPicker.getDocumentAsync({
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets[0]) return;
  const asset = result.assets[0];
  return {
    uri: asset.uri,
    name: asset.name,
    type: asset.mimeType || 'application/octet-stream',
    size: asset.size,
  };
}
export async function uploadAttachment(
  request: BackendRequest,
  file: PickedFile,
  applicationId: string,
  topUnit: string,
): Promise<FilePayload> {
  if (!applicationId || !topUnit) throw new Error(chatText('uploadContext'));
  const source = new File(file.uri);
  const size = file.size ?? source.size;
  if (size > 100 * 1024 * 1024) throw new Error(chatText('fileTooLarge'));
  const form = new FormData();
  // Expo 56 installs expo/fetch globally; its multipart encoder consumes native File blobs.
  form.append('file', source);
  const data = await request<unknown>('/file/upload/whole', {
    method: 'POST',
    body: form,
    query: {
      applicationId,
      libraryId: applicationId,
      topUnit,
      folderPath: 'static/im',
      fileName: file.name,
    },
  });
  const record = findUploadedFile(data);
  if (!record?.fileId && !record?.url && !record?.fileUrl && !record?.previewUrl)
    throw new Error(chatText('uploadFailed'));
  return {
    url: String(
      record.previewUrl ||
        record.fileUrl ||
        record.url ||
        '/apis/locode/file/download/file/' + encodeURIComponent(String(record.fileId)),
    ),
    ...(record.fileId ? { fileId: String(record.fileId) } : {}),
    name: file.name || String(record.fileName || 'attachment'),
    size,
    mime: file.type,
  };
}
function findUploadedFile(value: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(value)) {
    for (const item of value) {
      const file = findUploadedFile(item);
      if (file) return file;
    }
    return;
  }
  if (!value || typeof value !== 'object') return;
  const data = value as Record<string, unknown>;
  if (data.fileId || data.fileUrl || data.url || data.previewUrl) return data;
  for (const field of ['files', 'file', 'data', 'rows', 'result']) {
    const file = findUploadedFile(data[field]);
    if (file) return file;
  }
  return rows<Record<string, unknown>>(value)[0];
}
export async function openAttachment(baseUrl: string, token: string, payload: FilePayload) {
  const url = resolveFileUrl(baseUrl, payload.url, payload.fileId);
  if (!/^https?:/i.test(url)) throw new Error(chatText('downloadFailed'));
  const safeName = payload.name.replace(/[^\p{L}\p{N}._-]/gu, '_').slice(-120) || 'attachment';
  const directory = new Directory(
    Paths.cache,
    'im-downloads',
    Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
  );
  directory.create({ intermediates: true });
  const destination = new File(directory, safeName);
  const result = await File.downloadFileAsync(url, destination, {
    headers: fileHeaders(baseUrl, url, token),
    idempotent: true,
  });
  if (!(await Sharing.isAvailableAsync())) throw new Error(chatText('unsupportedFile'));
  await Sharing.shareAsync(result.uri, { mimeType: payload.mime, dialogTitle: payload.name });
}
