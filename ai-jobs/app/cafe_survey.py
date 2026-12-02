"""로컬 행신역 리뷰 조사 자료를 Python 분석 작업에 연결한다."""
from collections import Counter, defaultdict
from hashlib import sha256
import json
from pathlib import Path

from app.repositories.analyses import MockAnalysisRepository, ReviewInput
from app.review_summary import Review


_SURVEY_PATH = (Path(__file__).resolve().parents[2] / 'backend' / 'src' / 'modules'
                / 'cafeSurvey' / 'haengsin.json')
# JavaScript에서도 정밀도를 잃지 않는 로컬 리뷰 ID 범위다.
_REVIEW_ID_BASE = 1 << 51


def all_datas() -> tuple[Review, ...]:
    survey = json.loads(_SURVEY_PATH.read_text(encoding='utf-8'))
    cafe_ids: set[int] = set()
    reviews: dict[int, Review] = {}

    for cafe in survey['seed'] + survey['collected']:
        cafe_id = cafe['cafe_id']
        if type(cafe_id) is not int or cafe_id <= 0 or cafe_id in cafe_ids:
            raise ValueError(f"잘못되거나 중복된 조사 매장 ID: {cafe['name']}")
        cafe_ids.add(cafe_id)

        occurrences: Counter[str] = Counter()
        for content in cafe['reviews']:
            if not isinstance(content, str) or not content.strip():
                raise ValueError(f'잘못된 조사 리뷰 내용: {cafe_id}')
            occurrences[content] += 1
            identity = json.dumps([cafe_id, content, occurrences[content]], ensure_ascii=False).encode('utf-8')
            review_id = _REVIEW_ID_BASE + int.from_bytes(sha256(identity).digest()[:6], 'big')
            if review_id in reviews:
                raise ValueError(f'중복된 조사 리뷰 ID: {review_id}')
            reviews[review_id] = Review(review_id, cafe_id, content)

    return tuple(reviews.values())


def analysis_repository() -> MockAnalysisRepository:
    grouped: defaultdict[int, list[ReviewInput]] = defaultdict(list)
    for review in all_datas():
        grouped[review.cafe_id].append(ReviewInput(review.review_id, review.content))

    repository = MockAnalysisRepository()
    for cafe_id, reviews in grouped.items():
        repository.replace_reviews(cafe_id, tuple(reviews))
    return repository
