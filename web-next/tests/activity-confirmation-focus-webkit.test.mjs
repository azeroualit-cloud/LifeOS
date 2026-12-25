import {webkit} from 'playwright';
import {activityConfirmationFocusGate} from './helpers/activity-confirmation-focus.mjs';
activityConfirmationFocusGate('webkit',webkit,{});
