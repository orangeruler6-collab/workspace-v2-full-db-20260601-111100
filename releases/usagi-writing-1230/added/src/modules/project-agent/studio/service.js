import { request } from '../../../api/client'
import { parseWorkflowDocument } from '../../../api/tools'

export const assistantRequest=(name,body,signal)=>request('/api/agent/studio/'+name,{method:'POST',body,signal})
export const parseDocument=(body,signal)=>/\.(?:xlsx?|doc)$/i.test(body.filename)
  ?assistantRequest('document-file',body,signal):parseWorkflowDocument(body,signal)
export const readDocument=(body,signal)=>assistantRequest('document-link',body,signal)
