from django.urls import path

from . import views

urlpatterns = [
    path("state/", views.StateView.as_view()),
    path("items/check/", views.CheckItemsView.as_view()),
    path("items/remove/", views.RemoveItemsView.as_view()),
    path("meals/<int:pk>/status/", views.MealStatusView.as_view()),
    path("meals/<int:pk>/date/", views.MealDateView.as_view()),
    path("templates/<int:pk>/plan/", views.PlanTemplateView.as_view()),
    path("webhook/", views.WebhookView.as_view()),
]
