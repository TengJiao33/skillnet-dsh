import io
import json
import os
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch

import httpx
import requests
from openai import APIStatusError

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'python'))
from graph_build import AdaptivePacer, BuildProgress, direct_inference
from host_adapter import AnalysisRateLimitError
from worker import discover, normalize_proxy_bypass


def limit_error(status=429, retry_after=None):
    headers = {} if retry_after is None else {'Retry-After': str(retry_after)}
    response = httpx.Response(status, request=httpx.Request('POST', 'https://fixture.invalid'), headers=headers)
    return APIStatusError('Model service is busy', response=response, body=None)


class FakeClock:
    def __init__(self):
        self.time = 0
        self.delays = []

    def now(self):
        return self.time

    def wait(self, delay):
        self.delays.append(delay)
        self.time += delay


class GraphProgressTest(unittest.TestCase):
    def test_progress_protocol_and_cache_throttling(self):
        output = io.StringIO()
        with patch('host_adapter._output', output), patch('graph_build.monotonic', return_value=10):
            progress = BuildProgress(9)
            progress.update('正在提取技能画像', stage='profiles', totalSkills=13)
            for _ in range(12):
                progress.update('复用画像', increments={'profilesDone': 1, 'profilesCached': 1}, throttle=True)
            progress.update('新画像已落盘', increments={'profilesDone': 1, 'profilesGenerated': 1}, currentSkill='new')
            progress.update('正在生成向量', stage='vectors', vectorsTotal=13, vectorsCached=3, vectorsDone=3)
        frames = [json.loads(line) for line in output.getvalue().splitlines()]
        self.assertEqual(len(frames), 4)
        self.assertEqual([frame['type'] for frame in frames], ['analysis-progress'] * 4)
        self.assertEqual(frames[-2]['detail']['profilesDone'], 13)
        self.assertEqual(frames[-2]['detail']['profilesCached'], 12)
        self.assertEqual(frames[-2]['detail']['profilesGenerated'], 1)
        self.assertEqual(frames[-2]['detail']['currentSkill'], 'new')
        self.assertEqual(frames[-1]['detail']['vectorsCached'], 3)
        self.assertEqual(frames[-1]['detail']['elapsedSeconds'], 1)

    def test_direct_inference_uses_pacer_and_respects_provider_retry_after(self):
        clock, states = FakeClock(), []
        pacer = AdaptivePacer(12, now=clock.now, wait=clock.wait, on_state=lambda **state: states.append(state))
        for _ in range(40):
            pacer.call(lambda: None)
        self.assertEqual(pacer.capacity, 12)
        reply = SimpleNamespace(choices=[SimpleNamespace(finish_reason='stop', message=SimpleNamespace(content='OK'))])
        create = Mock(side_effect=[limit_error(retry_after=2), reply])
        client = SimpleNamespace(chat=SimpleNamespace(completions=SimpleNamespace(create=create)))
        infer = direct_inference(client, SimpleNamespace(model='fixture'), 'off', pacer)
        self.assertEqual(infer({'system': 'fixture', 'prompt': 'test'})['content'], 'OK')
        self.assertEqual(create.call_count, 2)
        self.assertIn({'concurrency': 6, 'maxConcurrency': 12, 'softCeiling': 11, 'rateLimitWaitSec': 2}, states)
        self.assertAlmostEqual(clock.delays[-1], 2)
        self.assertEqual(pacer.soft_ceiling, 11)
        while pacer.capacity < pacer.soft_ceiling:
            pacer.call(lambda: None)
        for _ in range(15):
            pacer.call(lambda: None)
        self.assertEqual(pacer.capacity, 11)
        pacer.call(lambda: None)
        self.assertEqual(pacer.capacity, 12)

    def test_single_request_failure_budget_resets_on_success_and_stops_after_four(self):
        clock = FakeClock()
        pacer = AdaptivePacer(12, now=clock.now, wait=clock.wait)
        okay = Mock(side_effect=[limit_error(), limit_error(), limit_error(), 'ok'])
        self.assertEqual(pacer.call(okay), 'ok')
        self.assertEqual(clock.delays, [5, 15, 30])
        always = Mock(side_effect=limit_error(503))
        with self.assertRaisesRegex(AnalysisRateLimitError, '已保留完成的建图缓存'):
            pacer.call(always)
        self.assertEqual(always.call_count, 4)
        self.assertEqual(clock.delays[-3:], [5, 15, 30])


class WorkerProxyTest(unittest.TestCase):
    def test_bracketed_loopback_is_accepted_by_the_openai_transport(self):
        environment = {'HTTPS_PROXY': 'http://127.0.0.1:8888', 'NO_PROXY': 'localhost,[::1],127.0.0.1'}
        with patch.dict(os.environ, environment, clear=True):
            normalize_proxy_bypass()
            self.assertEqual(os.environ['NO_PROXY'], 'localhost,::1,127.0.0.1')
            with httpx.Client():
                pass


class DiscoveryRetryTest(unittest.TestCase):
    def test_gateway_failure_retries_the_official_sdk_with_a_smaller_page(self):
        gateway = requests.Response()
        gateway.status_code = 504
        result = requests.Response()
        result.status_code = 200
        result._content = b'{"success":true,"data":[],"meta":{}}'
        args = dict(q='', mode='keyword', sort_by='stars', page=3, category='Development')
        with patch('requests.Session.get', side_effect=[gateway, result]) as get:
            self.assertEqual(discover('https://fixture.invalid', args, 18), ([], 9))
        self.assertEqual([(call.kwargs['params']['limit'], call.kwargs['timeout']) for call in get.call_args_list],
                         [(18, 12), (9, 15)])
        self.assertTrue(all(call.kwargs['params']['page'] == 3 for call in get.call_args_list))

    def test_double_timeout_is_localized_and_has_no_third_request(self):
        with patch('requests.Session.get', side_effect=requests.Timeout('transport timed out')) as get:
            with self.assertRaisesRegex(RuntimeError, '目录服务响应超时'):
                discover('https://fixture.invalid', dict(q=''), 18)
        self.assertEqual(get.call_count, 2)
