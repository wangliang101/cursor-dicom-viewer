import { createServer } from 'node:http'
import { demoRoot } from '../src/dicomwebSample.ts'
import { respond } from './pacsService.mjs'

createServer(respond).listen(8046, '127.0.0.1', () => console.log('只读合成 CT · ' + demoRoot))
