import {describe,it,expect} from 'vitest';
import {createCloudRetry,cloudErrorMessage} from './retry';
describe('cloud outage handling',()=>{
 it('backs off repeated failed background saves and allows a deliberate immediate retry',()=>{let clock=0;const retry=createCloudRetry(()=>clock);expect(retry.ready()).toBe(true);retry.failed();clock=29999;expect(retry.ready()).toBe(false);clock=30000;expect(retry.ready()).toBe(true);retry.failed();clock=89999;expect(retry.ready()).toBe(false);retry.reset();expect(retry.ready()).toBe(true);});
 it('never displays a reverse proxy HTML response as a sync error',()=>{expect(cloudErrorMessage(new Error('<!DOCTYPE html><html>521 Web server is down</html>'))).toContain('saved on this device');expect(cloudErrorMessage(new Error('Cloud conflict'))).toBe('Cloud conflict');});
});
