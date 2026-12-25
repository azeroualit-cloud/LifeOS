import {chromium} from 'playwright';
import {activityConfirmationFocusGate} from './helpers/activity-confirmation-focus.mjs';
activityConfirmationFocusGate('chromium',chromium,{channel:'chrome'});
