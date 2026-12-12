import storesRouter from './routes/stores';
import reviewsRouter, { reviewImagesRouter } from './routes/reviews';
import { comparisonRouter, cafeFeaturesRouter } from './modules/community/cafes';
import express from 'express';
import cors from 'cors';
import healthRouter from './routes/health';
import recommendationsRouter from './modules/recommendations/router';
import reviewSummariesRouter from './modules/reviewSummaries/router';
import cafesRouter from './modules/cafes/router';
import receiptsRouter from './routes/receipts';
import { errorHandler, notFound } from './middlewares/errorHandler';
import authRouter, { sessionRouter } from './modules/auth/router';
import usersRouter from './modules/users/router';
import ownerMenuBoardRouter from './modules/menuBoard/router';
import caffeineRouter from './modules/caffeine/router';
import caffeineCoachRouter from './modules/caffeineCoach/router';
import notificationsRouter from './modules/notifications/router';
import ownerInvitesRouter, { developmentOwnerRouter } from './modules/ownerInvites/router';
import ownerManagementRouter from './modules/ownerManagement/router';

import meetupsRouter from './modules/meetups/router';

import purchasesRouter, { purchaseStatisticsRouter } from './modules/purchases/router';
import couponsRouter from './modules/coupons/router';

import { ownerCommerceRouter, dealsRouter, eventsRouter, ordersRouter, paymentCallbacksRouter } from './modules/commerce/router';

import { paymentDemoGuard, paymentDemoRouter } from './modules/commerce/demoGuard';

export const app = express();

// ALB(프록시 1단) 뒤에서 실행되므로 X-Forwarded-For 의 마지막 1단계만 신뢰합니다.
// 이 설정이 없으면 req.ip 가 모든 사용자에게 ALB 주소로 잡혀 IP별 호출 제한이 하나로 합쳐집니다.
app.set('trust proxy', 1);

app.use(cors());
app.use(paymentDemoGuard);
app.use('/auth/dev/payment-demo', paymentDemoRouter);
app.use('/auth', developmentOwnerRouter);
app.use('/api/owner', ownerInvitesRouter);
app.use('/api/owner', ownerManagementRouter);
app.use('/api/owner', ownerMenuBoardRouter);
app.use('/api/receipts', receiptsRouter);
// Existing photo form: up to three 2 MiB images encoded as base64.
app.use('/api/reviews', express.json({ limit: '9mb' }));
app.use(express.json({ limit: '1mb' }));

app.use('/api/owner', ownerCommerceRouter);
app.use('/api/deals', dealsRouter);
app.use('/api/events', eventsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api/payments/kakaopay', paymentCallbacksRouter);
app.use('/api/meetups', meetupsRouter);
app.use('/health', healthRouter);
app.use('/api/reviews', reviewsRouter);
app.use('/api/review-images', reviewImagesRouter);
app.use('/api/menus', comparisonRouter);
app.use('/api/cafes', cafeFeaturesRouter);
app.use('/api/recommendations', recommendationsRouter);
// /api/caffeine 하위라 기존 카페인 라우터보다 먼저 등록합니다.
app.use('/api/caffeine/coach', caffeineCoachRouter);
app.use('/api/caffeine', caffeineRouter);
app.use('/api/notifications', notificationsRouter);
app.use('/api/cafes', reviewSummariesRouter);
app.use('/api/cafes', cafesRouter);
app.use('/stores', storesRouter);
// 기능 라우터는 여기에 추가합니다. 이미 쓰는 접두사에 라우터를 하나 더 붙이지 마세요. 예)
// app.use('/api/기능명', 기능Router);

// 앱이 /api 없이 호출하는 카카오 로그인만 예외로 /auth 를 씁니다.
app.use('/auth', authRouter);
app.use('/api/auth', sessionRouter);
app.use('/api/users', usersRouter);
app.use('/api/users', purchaseStatisticsRouter);
app.use('/api/purchases', purchasesRouter);
app.use('/api/coupons', couponsRouter);

// 아래 두 줄은 항상 맨 마지막에 둡니다.
app.use(notFound);
app.use(errorHandler);
