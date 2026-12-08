export const CONFIG = {
  API_URL: 'https://script.google.com/macros/s/AKfycbwQUWgxhUnIBA3w2iHzmj7Xf1nu5hC1M7uzWKxBHxHG8IAcUTv7QEexXmlakAFnScze/exec',
  CLIENT_ID: '561176652663-381m3emr36a8so4usunrovid3suel5jm.apps.googleusercontent.com'
};
CONFIG.MOCK = new URLSearchParams(location.search).has('demo') || !CONFIG.API_URL;
