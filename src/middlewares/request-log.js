import morgan from 'morgan';

// Bỏ phần sau dấu ?, vì launcher để token ở đó.
morgan.token('path', (req) => req.originalUrl.split('?')[0]);

export const requestLog = morgan(':date[iso] :method :path :status :response-time[0]ms', {
  skip: () => process.env.NODE_ENV === 'test',
});
