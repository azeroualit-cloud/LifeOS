import { chromium } from 'playwright';
import { fieldActionRowGate } from './helpers/field-action-row.mjs';
fieldActionRowGate('chromium',chromium,{channel:'chrome'});
