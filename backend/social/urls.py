from django.urls import path
from rest_framework.routers import DefaultRouter

from . import dates, views

router = DefaultRouter(trailing_slash=True)
router.register("posts", views.PostViewSet, basename="post")

urlpatterns = [
    path("dates/", dates.DatePlans.as_view()),
    path("dates/<int:pk>/interest/", dates.DateInterestView.as_view()),
    path("dates/<int:pk>/accept/<int:interest_id>/", dates.AcceptDateInterest.as_view()),
    path("dates/<int:pk>/messages/", dates.DateMessages.as_view()),
    path("health/", views.health),
    path("feed/", views.FeedView.as_view()),
    path("home/", views.HomeView.as_view()),
    path("leaderboard/today/", views.LeaderboardTodayView.as_view()),
    path("resources/", views.ResourcesView.as_view()),
    path("accelerator/", views.AcceleratorView.as_view()),
    path("accelerator/payment/", views.AcceleratorPaymentView.as_view()),
    path("accelerator/coupon/", views.AcceleratorCouponView.as_view()),
    path("accelerator/gifts/", views.AcceleratorGiftView.as_view()),
    path("accelerator/gift/check/", views.AcceleratorGiftCheckView.as_view()),
    path("stats/me/", views.MyStatsView.as_view()),
    path("activity/", views.ActivityView.as_view()),
    path("activity/seen/", views.ActivitySeenView.as_view()),
    path("questions/<int:pk>/answer/", views.AnswerQuestionView.as_view()),
    path("users/<str:username>/posts/", views.UserPostsView.as_view()),
    path("users/<str:username>/stats/", views.UserStatsView.as_view()),
    path("users/<str:username>/growth/", views.UserGrowthView.as_view()),
] + router.urls
