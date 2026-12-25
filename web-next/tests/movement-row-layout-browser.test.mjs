import {chromium} from 'playwright';
import {movementRowGate} from './helpers/movement-row-layout.mjs';
movementRowGate('chromium',chromium,{channel:'chrome'});
