from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, serializers, status
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import DateInterest, DateMessage, DatePlan
from .storage import delete_image, upload_image


class DatePlanSerializer(serializers.ModelSerializer):
    host = serializers.CharField(source="host.username", read_only=True)
    interested = serializers.BooleanField(read_only=True)
    photo = serializers.FileField(required=False, write_only=True)
    requests = serializers.SerializerMethodField()
    can_chat = serializers.SerializerMethodField()
    accepted = serializers.SerializerMethodField()
    can_request = serializers.SerializerMethodField()

    class Meta:
        model = DatePlan
        fields = ["id", "category", "activity", "place", "starts_at", "host",
                  "interested", "requests", "can_chat", "accepted", "can_request", "photo", "photo_url"]
        read_only_fields = ["photo_url"]

    def validate_starts_at(self, value):
        if value <= timezone.now():
            raise serializers.ValidationError("Choose a future date and time.")
        return value

    def get_requests(self, plan):
        if plan.host_id != self.context["request"].user.id or plan.agreed_at or plan.starts_at <= timezone.now():
            return []
        return [{"id": interest.id, "username": interest.user.username}
                for interest in plan.interests.select_related("user").order_by("id")]

    def get_can_chat(self, plan):
        return bool(plan.guest_id and self.context["request"].user.id in (plan.host_id, plan.guest_id))

    def get_accepted(self, plan):
        return plan.agreed_at is not None

    def get_can_request(self, plan):
        return (plan.host_id != self.context["request"].user.id
                and plan.agreed_at is None and plan.starts_at > timezone.now())


class DatePlans(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = DatePlanSerializer
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        return DatePlan.objects.select_related("host").filter(
            Q(starts_at__gte=timezone.now()) | Q(host=user) | Q(guest=user)
        ).annotate(interested=Exists(DateInterest.objects.filter(plan=OuterRef("pk"), user=user)))

    def perform_create(self, serializer):
        user = self.request.user
        photo = serializer.validated_data.pop("photo", None)
        if photo is None:
            serializer.save(host=user)
            return
        url, photo_id = upload_image(photo, user=user, kind="post", request=self.request)
        try:
            serializer.save(host=user, photo_url=url, photo_id=photo_id)
        except Exception:
            delete_image(photo_id)
            raise


class DateInterestView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk):
        plan = get_object_or_404(DatePlan.objects.select_for_update(), pk=pk)
        if plan.host_id == request.user.id or plan.agreed_at or plan.starts_at <= timezone.now():
            return Response({"detail": "This date is closed to new requests."}, status=status.HTTP_409_CONFLICT)
        DateInterest.objects.get_or_create(plan=plan, user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @transaction.atomic
    def delete(self, request, pk):
        plan = get_object_or_404(DatePlan.objects.select_for_update(), pk=pk)
        if plan.guest_id == request.user.id:
            return Response({"detail": "This request has already been accepted."}, status=status.HTTP_409_CONFLICT)
        DateInterest.objects.filter(plan=plan, user=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class AcceptDateInterest(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, pk, interest_id):
        plan = get_object_or_404(DatePlan.objects.select_for_update(), pk=pk, host=request.user)
        interest = get_object_or_404(DateInterest, pk=interest_id, plan=plan)
        if plan.guest_id == interest.user_id:
            return Response(status=status.HTTP_204_NO_CONTENT)
        if plan.agreed_at or plan.starts_at <= timezone.now():
            return Response({"detail": "This date is closed to new requests."}, status=status.HTTP_409_CONFLICT)
        plan.guest_id = interest.user_id
        plan.agreed_at = timezone.now()
        plan.save(update_fields=["guest", "agreed_at"])
        return Response(status=status.HTTP_204_NO_CONTENT)


class DateMessageSerializer(serializers.ModelSerializer):
    sender = serializers.CharField(source="sender.username", read_only=True)

    class Meta:
        model = DateMessage
        fields = ["id", "sender", "body", "sent_at"]
        read_only_fields = ["sent_at"]


class DateMessages(generics.ListCreateAPIView):
    permission_classes = [IsAuthenticated]
    serializer_class = DateMessageSerializer
    pagination_class = None

    def get_plan(self):
        participants = Q(host=self.request.user) | Q(guest=self.request.user)
        return get_object_or_404(DatePlan.objects.filter(participants, guest__isnull=False),
                                 pk=self.kwargs["pk"])

    def get_queryset(self):
        return self.get_plan().messages.select_related("sender")

    def perform_create(self, serializer):
        serializer.save(plan=self.get_plan(), sender=self.request.user)
