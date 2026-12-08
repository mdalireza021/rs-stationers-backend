export interface ApiSuccessResponse<T> {
  success: true;
  message: string;
  data: T;
  timestamp: string;
}

export interface ApiErrorResponse {
  success: false;
  message: string;
  statusCode: number;
  timestamp: string;
  path: string;
  /** Field-level details, e.g. validation messages. */
  errors?: string[];
}

/** Error body of the mobile app's routes: its `Data` / `Message` / `ErrorList` envelope. */
export interface MobileErrorResponse {
  /** Null, unless the route returns what the client needs to recover. */
  Data: object | null;
  Message: string;
  /** Field-level details, or the message itself when there are none. */
  ErrorList: string[];
}
