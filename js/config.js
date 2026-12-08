export const CONFIG = {
  API_URL: '',
  CLIENT_ID: ''
};
CONFIG.MOCK = new URLSearchParams(location.search).has('demo') || !CONFIG.API_URL;
