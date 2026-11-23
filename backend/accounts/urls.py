from django.urls import path
from rest_framework_simplejwt.views import TokenRefreshView

from . import views

urlpatterns = [
    path("auth/register/", views.RegisterView.as_view()),
    path("auth/login/", views.LoginView.as_view()),
    path("auth/google/", views.GoogleLoginView.as_view()),
    path("auth/refresh/", TokenRefreshView.as_view()),
    path("auth/logout/", views.LogoutView.as_view()),
    path("auth/password-reset/", views.PasswordResetRequestView.as_view()),
    path("auth/password-reset/confirm/", views.PasswordResetConfirmView.as_view()),
    path("me/", views.MeView.as_view()),
    path("me/password/", views.PasswordChangeView.as_view()),
    path("me/delete/", views.DeleteAccountView.as_view()),
    path("me/avatar/", views.AvatarView.as_view()),
    path("users/", views.UserSearchView.as_view()),
    path("users/<str:username>/", views.UserDetailView.as_view()),
    path("users/<str:username>/follow/", views.FollowView.as_view()),
]
