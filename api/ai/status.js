import hosted from '../../server/hosted-ai.cjs';
const handle = hosted.createHostedHandler();
export default function status(req,res) { return handle('status',req,res); }
