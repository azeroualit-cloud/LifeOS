import { chromium } from 'playwright';
import { mobileFieldFontGate } from './helpers/mobile-field-font.mjs';
mobileFieldFontGate('chromium', chromium, { channel: 'chrome' });
