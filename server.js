const jsonServer = require('json-server');
const server = jsonServer.create();
const router = jsonServer.router('data/db.json');
server.use(jsonServer.defaults());
server.use(router);
server.listen(process.env.PORT || 3000);