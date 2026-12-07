import axios from 'axios';
import { updateEvent } from './api';

jest.mock('axios', () => ({ create: jest.fn(() => ({
  post: jest.fn().mockResolvedValue({}),
  interceptors: { request: { use: jest.fn() }, response: { use: jest.fn() } },
})) }));
const client = axios.create.mock.results[0].value;
beforeEach(() => jest.clearAllMocks());

test('changing registration sends only its status and preserves mail settings', async () => {
  await updateEvent(4, { registration_open: true });
  const [url, body] = client.post.mock.calls[0];
  expect(url).toBe('/api/v1/events/4');
  expect(JSON.parse(JSON.stringify(body))).toEqual({ is_active: true });
});

test('an explicit empty default template is still sent to clear the setting', async () => {
  await updateEvent(4, { success_template_id: null });
  expect(JSON.parse(JSON.stringify(client.post.mock.calls[0][1]))).toEqual({ success_form_template: null });
});
