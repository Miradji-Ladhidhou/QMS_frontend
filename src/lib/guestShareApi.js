import { publicApi } from './publicApi.js';

const ACCESS_KEY_PREFIX = 'guest-share-access:';

function accessKey(token) {
  return `${ACCESS_KEY_PREFIX}${token}`;
}

function authorization(token) {
  const accessToken = sessionStorage.getItem(accessKey(token));
  return accessToken ? { Authorization: `Bearer ${accessToken}` } : {};
}

function sharePath(token, suffix = '') {
  return `/guest-shares/${encodeURIComponent(token)}${suffix}`;
}

async function withGuestSession(token, request) {
  try {
    return await request();
  } catch (error) {
    if ([401, 410].includes(error.response?.status)) {
      sessionStorage.removeItem(accessKey(token));
    }
    throw error;
  }
}

export const guestShareApi = {
  hasSession(token) {
    return Boolean(sessionStorage.getItem(accessKey(token)));
  },

  getLink(token) {
    return publicApi.get(sharePath(token));
  },

  getData(token) {
    return withGuestSession(token, () => publicApi.get(sharePath(token, '/data'), {
      headers: authorization(token),
    }));
  },

  sendCode(token, email) {
    return publicApi.post(sharePath(token, '/send-code'), { email });
  },

  async verifyCode(token, code) {
    const response = await publicApi.post(sharePath(token, '/verify'), { code });
    sessionStorage.setItem(accessKey(token), response.data.access_token);
    return response;
  },

  getItem(token, itemId) {
    return withGuestSession(token, () => publicApi.get(
      sharePath(token, `/items/${encodeURIComponent(itemId)}`),
      { headers: authorization(token) }
    ));
  },

  updateItem(token, itemId, changes) {
    return withGuestSession(token, () => publicApi.patch(
      sharePath(token, `/items/${encodeURIComponent(itemId)}`),
      changes,
      { headers: authorization(token) }
    ));
  },

  exportResource(token, { download = false, itemId, fileId, format } = {}) {
    return withGuestSession(token, () => publicApi.get(
      sharePath(token, download ? '/download' : '/export'),
      {
        headers: authorization(token),
        params: {
          ...(itemId ? { item_id: itemId } : {}),
          ...(fileId ? { file_id: fileId } : {}),
          ...(format ? { format } : {}),
        },
        responseType: download ? 'json' : 'blob',
      }
    ));
  },
};
