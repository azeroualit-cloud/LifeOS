import {chromium} from 'playwright';
import {operationalRowsGate} from './helpers/operational-rows.mjs';
operationalRowsGate('chromium',chromium,{channel:'chrome'});
