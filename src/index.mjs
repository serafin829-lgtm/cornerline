import { createServer } from "./server.mjs";
const port = Number(process.env.PORT || 8787);
createServer().listen(port, () => console.log(`CornerLine listening on http://localhost:${port}`));
