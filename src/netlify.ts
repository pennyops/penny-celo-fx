import app from './fx.js'
export default async (req: Request) => app.fetch(req)
export const config = { path: ['/', '/api/*'] }
