process.env.NODE_ENV ??= 'test';
process.env.PORT ??= '4000';
process.env.CLIENT_URL ??= 'http://localhost:5173';
process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:27017/tripsplit_test';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-minimum-32-characters-long';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-minimum-32-characters-long';
