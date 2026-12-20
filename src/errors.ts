export type AppErrorCode =
  | 'sourceMissing'
  | 'canvasUnavailable'
  | 'pngEncodingFailed'
  | 'editorCanvasUnavailable'
  | 'invalidLayout'
  | 'invalidPageSize'
  | 'unsupportedRotation'

export class AppError extends Error {
  constructor(public readonly code: AppErrorCode) {
    super(code)
  }
}
