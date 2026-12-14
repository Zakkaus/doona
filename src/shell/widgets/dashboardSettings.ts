import {storageKeys} from '../../api/storage';
import {dashboardDefaults, parseDashboard} from './dashboardLayout';
import {storedLayout} from './storedLayout';
const store = storedLayout(storageKeys.dashboard, parseDashboard, dashboardDefaults);
export const readDashboard = store.read;
export const saveDashboard = store.save;
export const useDashboardLayout = store.useLayout;
