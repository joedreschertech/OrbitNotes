import hosted from '../../server/hosted-ai.cjs';
const handle = hosted.createHostedHandler();
export const maxDuration = 150;
export default function request(req,res) { return handle('request',req,res); }
