// Build-time tests use isolated test databases even on a production host.
process.env.NODE_ENV = 'test';
delete process.env.COOKIE_SECURE;
