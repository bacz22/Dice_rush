import { randomUUID } from 'node:crypto';
import { BadRequestException } from '@nestjs/common';
import { profileAvatarIds, profileFrameIds, type ProfileUpdate } from '@dice-rush/shared-types';
import { normalizeDisplayName } from './credentials';

const requestIdPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function parseProfileUpdate(input: unknown): ProfileUpdate {
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    const { displayName, requestId, avatarId, frameId } = input as Record<string, unknown>;
    const keyCount = Object.keys(input).length;
    if ('displayName' in input && !('avatarId' in input) && !('frameId' in input)) {
      const name = normalizeDisplayName(displayName);
      // Older clients only send a display name. New clients can retry with their original request ID.
      if (!('requestId' in input)) return { displayName: name, requestId: randomUUID() };
      if (keyCount === 2 && typeof requestId === 'string' && requestIdPattern.test(requestId)) {
        return { displayName: name, requestId: requestId.toLowerCase() };
      }
    }
    if (keyCount === 1) {
      const avatar = profileAvatarIds.find((id) => id === avatarId);
      if (avatar) return { avatarId: avatar };
      const frame = profileFrameIds.find((id) => id === frameId);
      if (frame) return { frameId: frame };
    }
  }
  throw new BadRequestException({ code: 'INVALID_PROFILE_UPDATE', message: 'Thông tin cập nhật hồ sơ không hợp lệ.' });
}
