/** The platform of a registered phone; the numbers are the app's contract. */
export enum DeviceType {
  Android = 5,
  IOS = 10,
  Others = 20,
}

export const DEVICE_TYPES: readonly DeviceType[] = [
  DeviceType.Android,
  DeviceType.IOS,
  DeviceType.Others,
];

const NAMES: Record<DeviceType, string> = {
  [DeviceType.Android]: 'Android',
  [DeviceType.IOS]: 'iOS',
  [DeviceType.Others]: 'Others',
};

export const deviceTypeName = (type: DeviceType): string => NAMES[type];
