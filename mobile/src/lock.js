import * as SecureStore from "expo-secure-store";
import * as LocalAuthentication from "expo-local-authentication";

// Optional app lock: PIN (stored in the phone's secure keystore) with fingerprint/face unlock.
const KEY = "beka_pin";
export const lockEnabled = async () => !!(await SecureStore.getItemAsync(KEY));
export const setPin = (pin) => SecureStore.setItemAsync(KEY, pin);
export const clearPin = () => SecureStore.deleteItemAsync(KEY);
export const checkPin = async (pin) => (await SecureStore.getItemAsync(KEY)) === pin;
export async function biometric() {
  try {
    if (!(await LocalAuthentication.hasHardwareAsync()) || !(await LocalAuthentication.isEnrolledAsync())) return false;
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: "Unlock BEKA", disableDeviceFallback: true });
    return r.success;
  } catch { return false; }
}
