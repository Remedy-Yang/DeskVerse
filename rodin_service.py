"""Local Rodin adapter. Credentials and task subscriptions never reach the browser."""
import base64
import binascii
import hashlib
import ipaddress
from http.client import HTTPException
import json
import logging
import os
from pathlib import Path
import socket
import struct
import threading
import time
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID, uuid4

MAX_IMAGE_BYTES = 20 * 1024 * 1024
MAX_TOTAL_IMAGE_BYTES = 40 * 1024 * 1024
MAX_IMAGE_COUNT = 5
MAX_MODEL_BYTES = 80 * 1024 * 1024
API_BASE = 'https://api.hyper3d.com/api/v2/'
REFRESHABLE = ('queued', 'generating', 'downloading')
MAX_REFRESH_WORKERS = 2


def key_fingerprint(key):
    return hashlib.sha256(key.encode('utf-8')).hexdigest()


class ServiceError(Exception):
    def __init__(self, message, status=400, uncertain=False):
        super().__init__(message)
        self.status = status
        self.uncertain = uncertain


class RejectedKey(ServiceError):
    pass


def _validate_api_key(key):
    if not isinstance(key, str) or not key or len(key) > 4096:
        raise ServiceError('Rodin API 密钥格式无效。')
    if any(ord(character) > 127 or character.isspace() or ord(character) < 32 or ord(character) == 127 for character in key):
        raise ServiceError('Rodin API 密钥格式无效。')
    return key


def load_api_key(root):
    key = os.environ.get('RODIN_API_KEY', '').strip()
    if not key:
        path = Path(root) / '.env'
        if path.is_file():
            for line in path.read_text(encoding='utf-8').splitlines():
                name, separator, value = line.partition('=')
                if separator and name.strip() == 'RODIN_API_KEY':
                    key = value.strip().strip('\"\'')
                    break
    return _validate_api_key(key) if key else ''


def valid_id(value):
    try:
        if str(UUID(value)) != value:
            raise ValueError()
    except (ValueError, TypeError, AttributeError):
        raise ServiceError('任务编号无效。')
    return value


def decode_image(data):
    if not isinstance(data, str) or len(data) > ((MAX_IMAGE_BYTES + 2) // 3) * 4:
        raise ServiceError('照片不能超过 20 MB。', 413)
    try:
        image = base64.b64decode(data, validate=True)
    except (ValueError, binascii.Error):
        raise ServiceError('照片数据损坏。')
    if not image or len(image) > MAX_IMAGE_BYTES:
        raise ServiceError('请选择 20 MB 以内的照片。', 413)
    if image.startswith(b'\x89PNG\r\n\x1a\n'):
        return image, 'image/png', 'photo.png'
    if image.startswith(b'\xff\xd8\xff'):
        return image, 'image/jpeg', 'photo.jpg'
    if image[:4] == b'RIFF' and image[8:12] == b'WEBP':
        return image, 'image/webp', 'photo.webp'
    raise ServiceError('仅支持 PNG、JPG 或 WebP 照片。')


def decode_images(payload):
    if not isinstance(payload, dict) or 'image' in payload:
        raise ServiceError('请使用 images 数组提交照片。')
    encoded = payload.get('images')
    if not isinstance(encoded, list) or not 1 <= len(encoded) <= MAX_IMAGE_COUNT:
        raise ServiceError('请上传 1 至 5 张照片。')
    images = []
    total = 0
    for data in encoded:
        image, mime, filename = decode_image(data)
        total += len(image)
        if total > MAX_TOTAL_IMAGE_BYTES:
            raise ServiceError('照片总大小不能超过 40 MB。', 413)
        images.append((image, mime, filename))
    return images


def images_fingerprint(images):
    if len(images) == 1:
        return hashlib.sha256(images[0][0]).hexdigest()
    digest = hashlib.sha256()
    digest.update(b'DeskVerse-images-v1\0')
    digest.update(struct.pack('>I', len(images)))
    for image, _, _ in images:
        digest.update(struct.pack('>Q', len(image)))
        digest.update(image)
    return digest.hexdigest()


def multipart_image(images):
    boundary = 'DeskVerse' + uuid4().hex
    pieces = []
    fields = {'tier': 'Regular', 'geometry_file_format': 'glb',
              'material': 'PBR', 'quality': 'medium', 'condition_mode': 'concat'}
    for name, value in fields.items():
        pieces.append(('--' + boundary + '\r\nContent-Disposition: form-data; '
                       'name="' + name + '"\r\n\r\n' + value + '\r\n').encode())
    for image, content_type, filename in images:
        pieces.extend([
            ('--' + boundary + '\r\nContent-Disposition: form-data; name="images"; '
             'filename="' + filename + '"\r\nContent-Type: ' + content_type + '\r\n\r\n').encode(),
            image, b'\r\n',
        ])
    pieces.append(('--' + boundary + '--\r\n').encode())
    return b''.join(pieces), 'multipart/form-data; boundary=' + boundary


def provider_json(key, action, payload, content_type='application/json'):
    if content_type == 'application/json':
        payload = json.dumps(payload).encode()
    request = Request(API_BASE + action, data=payload, method='POST', headers={
        'Authorization': 'Bearer ' + key, 'Content-Type': content_type,
        'Accept': 'application/json',
    })
    try:
        with build_opener(NoRedirect).open(request, timeout=90) as response:
            data = response.read(1024 * 1024 + 1)
        if len(data) > 1024 * 1024:
            raise ServiceError('Rodin 返回的数据过大。', 502, uncertain=True)
        result = json.loads(data)
    except HTTPError as error:
        if error.code == 401:
            raise RejectedKey('Rodin 密钥无效或已撤销。', 502) from None
        messages = {403: 'Rodin 账户没有 API 访问权限。',
                    402: 'Rodin API 额度不足。', 429: 'Rodin 当前请求过多，请稍后查询。'}
        raise ServiceError(messages.get(error.code, 'Rodin 请求失败，请在控制台核对任务。'), 502,
                           uncertain=error.code >= 500 or 300 <= error.code < 400)
    except (URLError, TimeoutError, OSError, HTTPException):
        raise ServiceError('连接 Rodin 超时或网络不可用；不会自动重新提交付费任务。', 502, uncertain=True)
    except (ValueError, UnicodeError):
        raise ServiceError('Rodin 返回的数据无法解析，请在控制台核对任务。', 502, uncertain=True)
    if not isinstance(result, dict):
        raise ServiceError('Rodin 返回的任务格式无效。', 502, uncertain=True)
    if result.get('error'):
        messages = {'API_INSUFFICIENT_FUNDS': 'Rodin API 额度不足。',
                    'API_NO_ACTIVE_SUBSCRIPTION': '请先开通 Rodin API 订阅。',
                    'API_SUBSCRIPTION_PLAN_TOO_LOW': 'Rodin API 订阅不支持当前档位。',
                    'API_PARALLELISM_LIMIT_REACHED': 'Rodin 并行任务达到上限。',
                    'IMAGE_CONTENT_VIOLATION': '照片未通过 Rodin 内容审核。',
                    'API_OBJECT_NOT_FOUND_ON_IMAGE': '未在照片中找到独立物品。'}
        raise ServiceError(messages.get(result['error'], 'Rodin 未完成请求，请在控制台核对任务。'), 502)
    return result


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, request, fp, code, message, headers, newurl):
        return None


def download_glb(url):
    # 下载地址来自上游，但仍拒绝本机/内网 URL 和重定向，不向 CDN 转发密钥。
    try:
        parts = urlparse(url)
        safe_url = parts.scheme == 'https' and parts.hostname and not parts.username and not parts.password and parts.port in (None, 443)
    except (ValueError, TypeError):
        safe_url = False
    if not safe_url:
        raise ServiceError('Rodin 返回了不安全的下载地址。', 502)
    try:
        addresses = socket.getaddrinfo(parts.hostname, 443, type=socket.SOCK_STREAM)
        if not addresses or any(not ipaddress.ip_address(item[4][0]).is_global for item in addresses):
            raise ServiceError('拒绝访问内网下载地址。', 502)
        with build_opener(NoRedirect).open(Request(url), timeout=90) as response:
            data = response.read(MAX_MODEL_BYTES + 1)
    except (URLError, OSError, ValueError, HTTPException):
        raise ServiceError('GLB 下载失败，可重试下载；不会重新生成模型。', 502)
    if len(data) > MAX_MODEL_BYTES:
        raise ServiceError('生成的 GLB 超过 80 MB，请在 Rodin 控制台简化模型。', 413)
    if len(data) < 20 or data[:4] != b'glTF' or struct.unpack_from('<II', data, 4) != (2, len(data)):
        raise ServiceError('Rodin 未返回有效的 glTF 2.0 GLB。', 502)
    return data


class RodinService:
    def __init__(self, root, key):
        self.root = Path(root)
        self.key = key
        self.jobs = self.root / '.deskverse' / 'jobs'
        self.models = self.root / '.deskverse' / 'models'
        self.jobs.mkdir(parents=True, exist_ok=True)
        self.models.mkdir(parents=True, exist_ok=True)
        self.lock = threading.RLock()
        self.refreshing = set()
        self.refresh_workers = {}
        self.key_generation = 0
        self.key_rejected = False
        self.session_key = False
        # 上次进程中断时，不能判断上游是否扣费，保留记录并禁止自动重发。
        for path in self.jobs.glob('*.json'):
            job = json.loads(path.read_text(encoding='utf-8'))
            if job.get('status') == 'submitting':
                job.update(status='uncertain', error='上次提交期间服务中断，请先在 Rodin 控制台核对。')
                self.save(job)

    def save(self, job):
        target = self.jobs / (job['id'] + '.json')
        temporary = target.with_suffix('.tmp')
        temporary.write_text(json.dumps(job, ensure_ascii=False), encoding='utf-8')
        temporary.chmod(0o600)
        temporary.replace(target)

    def load(self, job_id):
        job_id = valid_id(job_id)
        alias = self.jobs / (job_id + '.alias')
        if alias.is_file():
            job_id = valid_id(alias.read_text(encoding='ascii'))
        path = self.jobs / (job_id + '.json')
        if not path.is_file():
            raise ServiceError('找不到该生成任务。', 404)
        return json.loads(path.read_text(encoding='utf-8'))

    def config(self):
        with self.lock:
            return bool(self.key) and not self.key_rejected, self.session_key

    def set_api_key(self, key):
        _validate_api_key(key)
        with self.lock:
            if self.key and key != self.key and not self.key_rejected:
                current = key_fingerprint(self.key)
                for path in self.jobs.glob('*.json'):
                    job = json.loads(path.read_text(encoding='utf-8'))
                    if (job.get('keyFingerprint') in (None, current)
                            and job['status'] in ('submitting', *REFRESHABLE)):
                        raise ServiceError('当前密钥有进行中的任务，完成后才能更换。', 409)
            self.key = key
            self.key_generation += 1
            self.key_rejected = False
            self.session_key = True

    @staticmethod
    def public(job):
        result = {name: job.get(name) for name in ('id', 'name', 'status', 'created', 'error', 'consumed')}
        result['imageCount'] = job.get('imageCount', 1)
        if job['status'] == 'ready':
            result['modelUrl'] = '/api/generation/models/' + job['id'] + '.glb'
        return result


    def list_jobs(self):
        with self.lock:
            jobs = [json.loads(path.read_text(encoding='utf-8')) for path in self.jobs.glob('*.json')]
            return [self.public(job) for job in sorted(jobs, key=lambda job: job['created'], reverse=True)]

    def submit(self, payload):
        if not isinstance(payload, dict):
            raise ServiceError('请求内容无效。')
        reuse_only = payload.get('reuseOnly') is True
        if not reuse_only and payload.get('confirmed') is not True:
            raise ServiceError('请确认照片上传和积分消耗。')
        job_id = valid_id(payload.get('id'))
        images = decode_images(payload)
        fingerprint = images_fingerprint(images)
        with self.lock:
            alias = self.jobs / (job_id + '.alias')
            if alias.is_file() or (self.jobs / (job_id + '.json')).is_file():
                existing = self.load(job_id)
                if existing['fingerprint'] != fingerprint:
                    raise ServiceError('该任务编号已用于另一组照片。', 409)
                return self.public(existing)
            matched = None
            for entry in self.jobs.glob('*.json'):
                existing = json.loads(entry.read_text(encoding='utf-8'))
                if existing.get('fingerprint') != fingerprint:
                    continue
                if existing['status'] != 'failed':
                    matched = existing
                    break
                if reuse_only and (matched is None or existing['created'] > matched['created']):
                    matched = existing
            if matched is not None:
                temporary = alias.with_suffix('.alias.tmp')
                temporary.write_text(matched['id'], encoding='ascii')
                temporary.replace(alias)
                return self.public(matched)
            if reuse_only:
                raise ServiceError('未找到与所选照片内容和顺序一致的本机任务。', 404)
            if not self.key:
                raise ServiceError('尚未配置 Rodin API 密钥。', 503)
            if self.key_rejected:
                raise ServiceError('Rodin 已拒绝当前密钥，请重新配置。', 503)
            key = self.key
            job = {'id': job_id, 'name': str(payload.get('name') or '照片模型')[:80],
                   'status': 'submitting', 'created': time.time(), 'fingerprint': fingerprint,
                   'keyFingerprint': key_fingerprint(key),
                   'imageCount': len(images), 'error': '', 'consumed': None, 'checked': 0}
            self.save(job)
            worker = threading.Thread(target=self._submit_job,
                                      args=(job, images, key, self.key_generation), daemon=True)
            worker.start()
            return self.public(job)

    def _submit_job(self, job, images, key, key_generation):
        rejected = False
        try:
            body, content_type = multipart_image(images)
            result = provider_json(key, 'rodin', body, content_type)
            subscription = result.get('jobs')
            if not result.get('uuid') or not isinstance(subscription, dict) or not subscription.get('subscription_key'):
                raise ServiceError('提交结果不完整，请在 Rodin 控制台核对；不会自动重发。', 502, uncertain=True)
            updates = dict(status='queued', task_uuid=result['uuid'],
                           subscription_key=subscription['subscription_key'], consumed=result.get('consumed'))
        except ServiceError as error:
            rejected = isinstance(error, RejectedKey)
            updates = dict(status='uncertain' if error.uncertain else 'failed', error=str(error))
        except Exception:
            updates = dict(status='uncertain', error='提交期间发生异常，请先在 Rodin 控制台核对任务。')
        with self.lock:
            if rejected and self.key_generation == key_generation:
                self.key_rejected = True
            job.update(updates)
            self.save(job)

    def advance_jobs(self):
        with self.lock:
            self.refresh_workers = {job_id: worker for job_id, worker in self.refresh_workers.items() if worker.is_alive()}
            slots = MAX_REFRESH_WORKERS - len(self.refresh_workers)
            if not slots or not self.key or self.key_rejected:
                return ()
            fingerprint, now = key_fingerprint(self.key), time.time()
            active = []
            for path in self.jobs.glob('*.json'):
                job = json.loads(path.read_text(encoding='utf-8'))
                if job['id'] not in self.refresh_workers and self._can_refresh(job, fingerprint, now):
                    active.append(job)
            active.sort(key=lambda job: job.get('checked', 0))
            workers = []
            for job in active[:slots]:
                job_id = job['id']
                worker = threading.Thread(target=self._refresh_background, args=(job_id,), daemon=True)
                self.refresh_workers[job_id] = worker
                worker.start()
                workers.append(worker)
            return tuple(workers)

    def _refresh_background(self, job_id):
        try:
            self.refresh(job_id)
        except Exception:
            logging.exception('无法更新本机建模任务 %s', job_id)

    def job_status(self, job_id):
        with self.lock:
            job = self.load(job_id)
            fingerprint = job.get('keyFingerprint')
            if job['status'] in REFRESHABLE and (
                    not self.key or fingerprint and fingerprint != key_fingerprint(self.key)):
                job['error'] = '任务已暂停，请重新启用提交任务时使用的 Rodin API 密钥。'
            elif job['status'] in REFRESHABLE and self.key_rejected:
                job['error'] = 'Rodin 已拒绝当前密钥，请重新配置后继续查询。'
            return self.public(job)

    def _can_refresh(self, job, fingerprint, now):
        return (job['status'] in REFRESHABLE and job.get('keyFingerprint') in (None, fingerprint)
                and job['id'] not in self.refreshing and now - job.get('checked', 0) >= 5)

    def refresh(self, job_id):
        with self.lock:
            job = self.load(job_id)
            job_id = job['id']
            key = self.key
            if not key or self.key_rejected or not self._can_refresh(job, key_fingerprint(key), time.time()):
                return self.public(job)
            key_generation = self.key_generation
            self.refreshing.add(job_id)
        try:
            rejection = None
            checked = time.time()
            try:
                if job['status'] != 'downloading':
                    response = provider_json(key, 'status', {'subscription_key': job['subscription_key']})
                    entries = response.get('jobs')
                    if not isinstance(entries, list) or not entries or any(not isinstance(entry, dict) for entry in entries):
                        raise ServiceError('Rodin 返回了无效的状态，将稍后重新查询。', 502)
                    statuses = [entry.get('status') for entry in entries]
                    if any(status not in ('Waiting', 'Generating', 'Done', 'Failed') for status in statuses):
                        raise ServiceError('Rodin 返回未知状态，将稍后重新查询。', 502)
                    if 'Failed' in statuses:
                        job.update(status='failed', error='Rodin 生成失败，请在控制台查看详情。')
                    elif statuses and all(status == 'Done' for status in statuses):
                        job['status'] = 'downloading'
                    else:
                        job['status'] = 'generating' if 'Generating' in statuses else 'queued'
                        job['error'] = ''
                if job['status'] == 'downloading':
                    result = provider_json(key, 'download', {'task_uuid': job['task_uuid']})
                    items = result.get('list')
                    if not isinstance(items, list):
                        raise ServiceError('Rodin 尚未返回文件列表，稍后将重试下载。', 502)
                    item = next((item for item in items if isinstance(item, dict) and str(item.get('name', '')).lower().endswith('.glb') and isinstance(item.get('url'), str)), None)
                    if not item:
                        raise ServiceError('Rodin 的结果还没有可用 GLB，稍后将重试下载。', 502)
                    model = download_glb(item['url'])
                    path = self.models / (job['id'] + '.glb')
                    temporary = path.with_suffix('.tmp')
                    temporary.write_bytes(model)
                    temporary.replace(path)
                    job.update(status='ready', error='')
            except RejectedKey as error:
                rejection = str(error)
            except (ServiceError, HTTPException) as error:
                job['error'] = str(error) if isinstance(error, ServiceError) else '连接中断，将稍后重试查询或下载。'
                if isinstance(error, ServiceError) and error.status == 413:
                    job['status'] = 'failed'
            except OSError:
                job['error'] = '无法保存模型，请检查磁盘剩余空间后重试下载。'
            with self.lock:
                if rejection is None or self.key_generation == key_generation:
                    job['checked'] = checked
                    if rejection is not None:
                        job['error'] = rejection
                        self.key_rejected = True
                self.save(job)
                return self.public(job)
        finally:
            with self.lock:
                self.refreshing.remove(job_id)

    def model_path(self, job_id):
        with self.lock:
            job = self.load(job_id)
            path = self.models / (job['id'] + '.glb')
            if job['status'] != 'ready' or not path.is_file():
                raise ServiceError('GLB 尚未就绪。', 409)
            return path
