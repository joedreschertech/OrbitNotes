import hosted from '../../server/hosted-ai.cjs';
const handle = hosted.createHostedHandler();
export default function usage(req,res) { return handle('usage',req,res); }
