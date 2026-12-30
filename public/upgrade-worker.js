import {planUpgrades} from './upgrade-path.js';

self.onmessage = ({data}) => {
  self.postMessage(planUpgrades(...data));
};
