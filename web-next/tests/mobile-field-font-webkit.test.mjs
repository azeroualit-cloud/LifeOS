import { webkit } from 'playwright';
import { mobileFieldFontGate } from './helpers/mobile-field-font.mjs';
mobileFieldFontGate('webkit', webkit, {});
